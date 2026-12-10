
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

import {
  S3Client,
  PutObjectCommand,
} from "npm:@aws-sdk/client-s3@3.1184.0";

import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.1184.0";

const allowedOrigins = [
  "https://umuhuza.online",
  "https://www.umuhuza.online",
    "https://umuhuza-com.pages.dev",
  "https://umuhuza-com-a1xv.vercel.app",
    "https://umuhuza-com.pages.dev",
  "https://b70f4e1a.umuhuza-com.pages.dev",
  "http://localhost:5173",
  "http://localhost",
  "https://localhost",
  "capacitor://localhost",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("Origin");
  const allowed = !origin || allowedOrigins.includes(origin);

  return {
    "Access-Control-Allow-Origin": origin && allowed
      ? origin
      : "https://umuhuza.online",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}

function jsonResponse(
  req: Request,
  data: unknown,
  status = 200,
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: getCorsHeaders(req),
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");

  if (origin && !allowedOrigins.includes(origin)) {
    return jsonResponse(req, { error: "Origin not allowed" }, 403);
  }

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: getCorsHeaders(req),
    });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    // 1. Server configuration

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

    const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
    const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
    const endpoint = Deno.env.get("R2_ENDPOINT");

    const publicBucket = Deno.env.get("R2_PUBLIC_BUCKET");
    const privateBucket = Deno.env.get("R2_PRIVATE_BUCKET");

    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      !accessKeyId ||
      !secretAccessKey ||
      !endpoint ||
      !publicBucket ||
      !privateBucket
    ) {
      throw new Error("Required server configuration is missing");
    }

    // 2. Authenticate the user

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse(req, {
        error: "Authentication required",
      }, 401);
    }

    const token = authHeader.slice("Bearer ".length);

    const supabase = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        global: {
          headers: {
            Authorization: authHeader,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(req, {
        error: "Invalid authentication",
      }, 401);
    }

    // 3. Read upload request

    const body = await req.json();

    const category = body.category;
    const role = body.role;
    const contentType = body.contentType;
    const fileSize = Number(body.fileSize);
    const index = Number(body.index ?? 0);

    const conversationId =
      typeof body.conversationId === "string"
        ? body.conversationId
        : "";

    let bucket: string;
    let objectKey: string;

    // 4. Prepare R2 connection

    const r2 = new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    // =================================================
    // CHAT IMAGE UPLOAD
    // =================================================

    if (category === "chat") {
      if (!conversationId) {
        return jsonResponse(req, {
          error: "Conversation ID is required",
        }, 400);
      }

      if (contentType !== "image/jpeg") {
        return jsonResponse(req, {
          error: "Only JPEG images are supported",
        }, 400);
      }

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > 250 * 1024
      ) {
        return jsonResponse(req, {
          error: "Chat image must not exceed 250 KB",
        }, 400);
      }

      // Verify that the authenticated user belongs
      // to the requested conversation.

      const {
        data: conversation,
        error: conversationError,
      } = await supabase
        .from("conversations")
        .select("id, participant_one, participant_two")
        .eq("id", conversationId)
        .maybeSingle();

      if (conversationError) {
        console.error(
          "Conversation verification error:",
          conversationError,
        );

        return jsonResponse(req, {
          error: "Unable to verify conversation",
        }, 500);
      }

      const isParticipant =
        conversation &&
        (
          conversation.participant_one === user.id ||
          conversation.participant_two === user.id
        );

      if (!isParticipant) {
        return jsonResponse(req, {
          error: "You are not a participant in this conversation",
        }, 403);
      }

      bucket = privateBucket;

      objectKey =
        `chat/${conversationId}/${user.id}/${Date.now()}-${crypto.randomUUID()}.jpg`;
    }

    // =================================================
    // PROFILE AND AVATAR UPLOADS
    // =================================================

    else if (
      category === "profile" ||
      category === "avatar"
    ) {
      if (!["main", "thumb", "additional"].includes(role)) {
        return jsonResponse(req, {
          error: "Invalid photo role",
        }, 400);
      }

      if (contentType !== "image/jpeg") {
        return jsonResponse(req, {
          error: "Only JPEG images are supported",
        }, 400);
      }

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > 5 * 1024 * 1024
      ) {
        return jsonResponse(req, {
          error: "Image must be under 5 MB",
        }, 400);
      }

      if (!Number.isInteger(index) || index < 0 || index > 3) {
        return jsonResponse(req, {
          error: "Invalid photo index",
        }, 400);
      }

      if (category === "avatar") {
        if (role !== "main" || index !== 0) {
          return jsonResponse(req, {
            error: "Invalid avatar upload",
          }, 400);
        }
      }

      if (category === "profile") {
        if (
          (role === "main" && index !== 0) ||
          (role === "thumb" && index !== 0) ||
          (role === "additional" && index === 0)
        ) {
          return jsonResponse(req, {
            error: "Invalid profile photo role or index",
          }, 400);
        }
      }

      bucket = publicBucket;

      const randomId = crypto.randomUUID();
      const timestamp = Date.now();

      if (category === "avatar") {
        objectKey =
          `${user.id}-${timestamp}-${randomId}.jpg`;
      } else {
        const suffix = role === "thumb" ? "-thumb" : "";

        objectKey =
          `${user.id}/${timestamp}-${index}-${randomId}${suffix}.jpg`;
      }
    }

    // =================================================
    // =================================================
    // MEMBERSHIP PAYMENT PROOF UPLOADS
    // PRIVATE BUCKET — USER'S OWN FOLDER
    // =================================================

    else if (category === "membership_proof") {
      const allowedProofTypes: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "application/pdf": "pdf",
      };

      const extension = allowedProofTypes[contentType];

      if (!extension) {
        return jsonResponse(req, {
          error: "Only JPEG, PNG and PDF proofs are supported",
        }, 400);
      }

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > 5 * 1024 * 1024
      ) {
        return jsonResponse(req, {
          error: "Payment proof must not exceed 5 MB",
        }, 400);
      }

      bucket = privateBucket;

      objectKey =
        `membership-proofs/${user.id}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    }
    // MENYANIBI ARTICLE IMAGE UPLOADS
    // ADMIN ONLY
    // =================================================

    else if (category === "menyanibi") {
      const adminEmail = "evijecarif57@gmail.com";

      if (
        user.email?.toLowerCase().trim() !== adminEmail
      ) {
        return jsonResponse(req, {
          error: "Admin access required",
        }, 403);
      }

      if (!["cover", "content"].includes(role)) {
        return jsonResponse(req, {
          error: "Invalid Menyanibi image role",
        }, 400);
      }

      if (contentType !== "image/jpeg") {
        return jsonResponse(req, {
          error: "Only JPEG images are supported",
        }, 400);
      }

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > 5 * 1024 * 1024
      ) {
        return jsonResponse(req, {
          error: "Menyanibi image must not exceed 5 MB",
        }, 400);
      }

      bucket = publicBucket;

      const articleFolder = crypto.randomUUID();
      const imageId = crypto.randomUUID();

  objectKey = `menyanibi/articles/${articleFolder}/${role}-${imageId}.jpg`;
    }

    else {
      return jsonResponse(req, {
        error: "Invalid upload category",
      }, 400);
    }

    // 5. Generate signed upload URL

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(r2, command, {
      expiresIn: 300,
    });

    return jsonResponse(req, {
      success: true,
      uploadUrl,
      objectKey,
      expiresIn: 300,
    });

  } catch (error) {
    console.error("R2 upload URL error:", error);

    return jsonResponse(req, {
      error: "Unable to prepare image upload",
    }, 500);
  }
});


