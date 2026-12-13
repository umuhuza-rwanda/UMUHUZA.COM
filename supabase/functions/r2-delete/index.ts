
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

import {
  S3Client,
  DeleteObjectCommand,
} from "npm:@aws-sdk/client-s3@3.1184.0";

const allowedOrigins = [
  "https://umuhuza.online",
  "https://www.umuhuza.online",
  "https://umuhuza-com.pages.dev",
  "https://umuhuza-com-a1xv.vercel.app",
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
    "Access-Control-Allow-Origin":
      origin && allowed ? origin : "https://umuhuza.online",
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

    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      !accessKeyId ||
      !secretAccessKey ||
      !endpoint ||
      !publicBucket
    ) {
      throw new Error("Required server configuration is missing");
    }

    // 2. Authenticate user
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
          headers: { Authorization: authHeader },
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

    // 3. Read requested object key
    const body = await req.json();
    const objectKey = body.objectKey;

    if (
      typeof objectKey !== "string" ||
      !objectKey ||
      objectKey.length > 1024
    ) {
      return jsonResponse(req, {
        error: "Valid object key is required",
      }, 400);
    }

    // Only allow files inside this user's profile folder.
    if (!objectKey.startsWith(`${user.id}/`)) {
      return jsonResponse(req, {
        error: "You cannot delete another user's image",
      }, 403);
    }

    // 4. Verify the image belongs to this user's additional photos
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("profile_photos, profile_photo_paths")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return jsonResponse(req, {
        error: "Unable to verify your profile",
      }, 500);
    }

    const photoPaths = Array.isArray(profile.profile_photo_paths)
      ? profile.profile_photo_paths
      : [];

    const photoUrls = Array.isArray(profile.profile_photos)
      ? profile.profile_photos
      : [];

    const photoIndex = photoPaths.indexOf(objectKey);

    // Index zero is reserved for the main profile photo.
    if (photoIndex <= 0) {
      return jsonResponse(req, {
        error: "This image is not an authorized additional photo",
      }, 403);
    }

    // 5. Remove the photo reference from the database first.
    const updatedPaths = photoPaths.filter(
      (_path: string, index: number) => index !== photoIndex,
    );

    const updatedUrls = photoUrls.filter(
      (_url: string, index: number) => index !== photoIndex,
    );

    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        profile_photo_paths: updatedPaths,
        profile_photos: updatedUrls,
        profile_photo_count: updatedPaths.length,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (updateError) {
      console.error("Profile photo database update error:", updateError);

      return jsonResponse(req, {
        error: "Unable to remove the photo from your profile",
      }, 500);
    }

    // 6. Delete the actual object from Cloudflare R2.
    const r2 = new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    try {
      await r2.send(
        new DeleteObjectCommand({
          Bucket: publicBucket,
          Key: objectKey,
        }),
      );
    } catch (deleteError) {
      console.error("R2 object deletion error:", deleteError);

      return jsonResponse(req, {
        success: true,
        cleanupPending: true,
        message: "Photo removed from your profile; R2 cleanup needs attention.",
      });
    }

    return jsonResponse(req, {
      success: true,
      message: "Additional photo deleted successfully",
    });
  } catch (error) {
    console.error("R2 delete error:", error);

    return jsonResponse(req, {
      error: "Unable to delete profile photo",
    }, 500);
  }
});
