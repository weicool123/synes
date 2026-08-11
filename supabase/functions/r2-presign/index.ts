
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req: any) => {
  // 0. Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 1. Validate Environment Variables for PRIVATE BUCKET (synes-assets)
    // These variables MUST be configured in Supabase Secrets for the private bucket.
    const R2_ENDPOINT = Deno.env.get('R2_ENDPOINT');
    const R2_ACCESS_KEY_ID = Deno.env.get('R2_ACCESS_KEY_ID');
    const R2_SECRET_ACCESS_KEY = Deno.env.get('R2_SECRET_ACCESS_KEY');
    const R2_BUCKET_NAME = Deno.env.get('R2_BUCKET_NAME'); // Should be 'synes-assets'

    if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET_NAME) {
       console.error("Missing Private R2 Environment Variables (R2_ prefix)!");
       throw new Error("Server Configuration Error: Missing Private Storage Credentials");
    }

    // 2. Auth Check - Strict Authentication Required for Private Bucket
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
        return new Response(JSON.stringify({ error: 'Missing Authorization Header' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { 
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false }
      }
    )

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token);

    if (authError || !user) {
      console.error("Auth Failed:", authError);
      return new Response(JSON.stringify({ error: 'Unauthorized', details: authError?.message }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 3. Process Request
    const body = await req.json().catch(() => ({})); 
    const { action, filename, fileType } = body;

    if (!filename || !action) {
         throw new Error("Missing filename or action in request body");
    }

    const S3 = new S3Client({
      region: 'auto',
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    })

    // Security: Enforce path isolation (User can only access their own folder in Private Bucket)
    // Format: user_id/path/to/file
    let key = filename;
    if (!key.startsWith(user.id + '/')) {
        key = `${user.id}/${filename}`;
    }

    let url = ''

    if (action === 'upload') {
      const command = new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
        ContentType: fileType,
      })
      // Upload link valid for 10 minutes
      url = await getSignedUrl(S3, command, { expiresIn: 600 })
    } else if (action === 'download') {
      const command = new GetObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
      })
      // Download link valid for 1 hour (Private access)
      url = await getSignedUrl(S3, command, { expiresIn: 3600 })
    } else {
        throw new Error("Invalid action. Must be 'upload' or 'download'.");
    }

    // Return signed URL and the Key (Path)
    return new Response(JSON.stringify({ url, key }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error: any) {
    console.error("R2 Private Presign Error:", error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
