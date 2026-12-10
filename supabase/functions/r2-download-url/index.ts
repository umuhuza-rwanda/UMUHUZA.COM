
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

import {
  S3Client,
  GetObjectCommand,
} from "npm:@aws-sdk/client-s3@3.1184.0";

import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.1184.0";

const allowedOrigins = [
  "https://umuhuza.online",
  "https://www.umuhuza.online",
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
    return jsonResponse(req, {
      error: "Origin not allowed",
    }, 403);
  }

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: getCorsHeaders(req),
    });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, {
      error: "Method not allowed",
    }, 405);
  }

  try {
    // 1. Server configuration

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

    const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
    const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
    const endpoint = Deno.env.get("R2_ENDPOINT");
    const privateBucket = Deno.env.get("R2_PRIVATE_BUCKET");

    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      !accessKeyId ||
      !secretAccessKey ||
      !endpoint ||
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

    // 3. Read and validate message ID

    const body = await req.json();

    // MEMBERSHIP PAYMENT PROOF DOWNLOAD
    // ADMIN ONLY — NEVER ACCEPT AN OBJECT PATH FROM THE CLIENT

    const paymentRequestId =
      typeof body.paymentRequestId === "string"
        ? body.paymentRequestId.trim()
        : "";

    if (paymentRequestId) {
      const {
        data: isAdmin,
        error: adminError,
      } = await supabase.rpc("is_membership_admin");

      if (adminError) {
        console.error("Membership admin verification error:", adminError);

        return jsonResponse(req, {
          error: "Unable to verify administrator access",
        }, 500);
      }

      if (isAdmin !== true) {
        return jsonResponse(req, {
          error: "Administrator access required",
        }, 403);
      }

      const {
        data: paymentRequest,
        error: paymentRequestError,
      } = await supabase
        .from("membership_payment_requests")
        .select("id, user_id, proof_path")
        .eq("id", paymentRequestId)
        .maybeSingle();

      if (paymentRequestError) {
        console.error(
          "Membership payment request lookup error:",
          paymentRequestError,
        );

        return jsonResponse(req, {
          error: "Unable to retrieve payment proof",
        }, 500);
      }

      if (!paymentRequest || !paymentRequest.proof_path) {
        return jsonResponse(req, {
          error: "Payment proof not found",
        }, 404);
      }

      const objectKey = paymentRequest.proof_path;
      const expectedPrefix =
        `membership-proofs/${paymentRequest.user_id}/`;

      const fileName =
        typeof objectKey === "string" &&
        objectKey.startsWith(expectedPrefix)
          ? objectKey.slice(expectedPrefix.length)
          : "";

      if (
        !fileName ||
        fileName.includes("..") ||
        fileName.includes("\\") ||
        !/^[A-Za-z0-9-]+\.(jpg|jpeg|png|pdf)$/i.test(fileName)
      ) {
        return jsonResponse(req, {
          error: "Invalid private payment proof path",
        }, 409);
      }

      const r2 = new S3Client({
        region: "auto",
        endpoint,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });

      const command = new GetObjectCommand({
        Bucket: privateBucket,
        Key: objectKey,
      });

      const downloadUrl = await getSignedUrl(
        r2,
        command,
        {
          expiresIn: 300,
        },
      );

      return jsonResponse(req, {
        success: true,
        downloadUrl,
        expiresIn: 300,
      });
    }


    const messageId =
      typeof body.messageId === "string"
        ? body.messageId.trim()
        : "";

    if (!messageId) {
      return jsonResponse(req, {
        error: "Message ID is required",
      }, 400);
    }

    // 4. Find the image message

    const {
      data: message,
      error: messageError,
    } = await supabase
      .from("messages")
      .select(`
        id,
        conversation_id,
        sender_id,
        message_type,
        image_path,
        expires_at
      `)
      .eq("id", messageId)
      .eq("message_type", "image")
      .maybeSingle();

    if (messageError) {
      console.error(
        "Image message lookup error:",
        messageError,
      );

      return jsonResponse(req, {
        error: "Unable to verify image message",
      }, 500);
    }

    if (!message) {
      return jsonResponse(req, {
        error: "Image message not found",
      }, 404);
    }

    // 5. Check message expiration

    if (
      !message.expires_at ||
      new Date(message.expires_at).getTime() <= Date.now()
    ) {
      return jsonResponse(req, {
        error: "This image has expired",
      }, 410);
    }

    // 6. Verify conversation membership

    const {
      data: conversation,
      error: conversationError,
    } = await supabase
      .from("conversations")
      .select("id, participant_one, participant_two")
      .eq("id", message.conversation_id)
      .maybeSingle();

    if (conversationError) {
      console.error(
        "Conversation lookup error:",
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
        error: "You cannot access this conversation image",
      }, 403);
    }

    // 7. Validate that this is an R2 chat object key

    const objectKey = message.image_path;

    if (
      typeof objectKey !== "string" ||
      !objectKey.startsWith(
        `chat/${message.conversation_id}/`,
      ) ||
      !objectKey.endsWith(".jpg")
    ) {
      return jsonResponse(req, {
        error: "This image is not stored in private R2",
      }, 409);
    }

    // 8. Connect to private R2 bucket

    const r2 = new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    // 9. Generate temporary download URL

    const command = new GetObjectCommand({
      Bucket: privateBucket,
      Key: objectKey,
    });

    const downloadUrl = await getSignedUrl(
      r2,
      command,
      {
        expiresIn: 300,
      },
    );

    return jsonResponse(req, {
      success: true,
      downloadUrl,
      expiresIn: 300,
    });

  } catch (error) {
    console.error("R2 download URL error:", error);

    return jsonResponse(req, {
      error: "Unable to prepare image download",
    }, 500);
  }
});

