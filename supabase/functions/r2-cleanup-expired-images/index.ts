
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

import {
  S3Client,
  DeleteObjectCommand,
} from "npm:@aws-sdk/client-s3@3.1184.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  try {

    if (req.method !== "POST") {
      return new Response(
        JSON.stringify({ error: "Method not allowed" }),
        {
          status: 405,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    // ==========================================
    // 1. AUTHENTICATE USER
    // ==========================================

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      throw new Error("Missing authorization header.");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error("Supabase configuration is missing.");
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        global: {
          headers: {
            Authorization: authHeader,
          },
        },
      }
    );

    const token = authHeader.replace(/^Bearer\s+/i, "");

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      throw new Error("Unauthorized user.");
    }

    // ==========================================
    // 2. CONNECT TO PRIVATE R2 BUCKET
    // ==========================================

    const endpoint = Deno.env.get("R2_ENDPOINT");
    const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
    const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
    const privateBucket = Deno.env.get("R2_PRIVATE_BUCKET");

    if (
      !endpoint ||
      !accessKeyId ||
      !secretAccessKey ||
      !privateBucket
    ) {
      throw new Error("R2 configuration is missing.");
    }

    const s3 = new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    // ==========================================
    // 3. FIND EXPIRED IMAGES SENT BY THIS USER
    // ==========================================

    const now = new Date().toISOString();

    const {
      data: expiredMessages,
      error: queryError,
    } = await supabase
      .from("messages")
      .select(`
        id,
        sender_id,
        conversation_id,
        image_path,
        expires_at
      `)
      .eq("sender_id", user.id)
      .eq("message_type", "image")
      .not("image_path", "is", null)
      .not("expires_at", "is", null)
      .lte("expires_at", now)
      .limit(100);

    if (queryError) {
      throw queryError;
    }

    if (!expiredMessages || expiredMessages.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          deleted: 0,
          message: "No expired images found.",
        }),
        {
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    // ==========================================
    // 4. DELETE R2 OBJECTS AND MESSAGE RECORDS
    // ==========================================

    let deletedCount = 0;
    let failedCount = 0;

    for (const item of expiredMessages) {

      const objectKey = item.image_path;

      // Only allow objects belonging to this user
      // in the expected conversation folder.

      const expectedPrefix =
        `chat/${item.conversation_id}/${user.id}/`;

      if (
        typeof objectKey !== "string" ||
        !objectKey.startsWith(expectedPrefix) ||
        !objectKey.endsWith(".jpg")
      ) {
        console.error(
          "Rejected unexpected R2 object key:",
          item.id
        );

        failedCount++;
        continue;
      }

      try {

        // Delete the image from private R2 storage.
        await s3.send(
          new DeleteObjectCommand({
            Bucket: privateBucket,
            Key: objectKey,
          })
        );

        // Delete its expired database record.
        const {
          error: deleteError,
        } = await supabase
          .from("messages")
          .delete()
          .eq("id", item.id)
          .eq("sender_id", user.id);

        if (deleteError) {
          throw deleteError;
        }

        deletedCount++;

      } catch (error) {

        console.error(
          "Unable to clean expired image:",
          item.id,
          error
        );

        failedCount++;

      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        deleted: deletedCount,
        failed: failedCount,
      }),
      {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );

  } catch (error) {

    console.error(
      "R2 expired image cleanup error:",
      error
    );

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error
  ? error.message
  : String(error),
      }),
      {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );

  }
});
