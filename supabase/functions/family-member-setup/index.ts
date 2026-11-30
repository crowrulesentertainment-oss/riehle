import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://crowrulesentertainment-oss.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });
  try {
    const { action = "setup", invite_token, password } = await req.json();
    if (typeof invite_token !== "string" || invite_token.length !== 64) throw new Error("This invitation link is invalid or expired.");
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Family account setup is temporarily unavailable.");
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(invite_token));
    const tokenHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    const { data: invitation, error: lookupError } = await admin.from("family_invitations")
      .select("id,email,login_name,display_name,family_id,expires_at,accepted_at,revoked_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (lookupError) throw lookupError;
    if (!invitation || !invitation.login_name || invitation.accepted_at || invitation.revoked_at || new Date(invitation.expires_at) <= new Date()) {
      throw new Error("This invitation is invalid, expired, or has already been used.");
    }
    const { data: family, error: familyError } = await admin.from("families").select("name").eq("id", invitation.family_id).single();
    if (familyError) throw familyError;
    if (action === "preview") {
      return new Response(JSON.stringify({ ok: true, login_name: invitation.login_name, display_name: invitation.display_name, family_name: family.name }), { status: 200, headers: cors });
    }
    if (action !== "setup") throw new Error("Unsupported invitation action.");
    if (typeof password !== "string" || password.length < 10 || password.length > 128) throw new Error("Choose a password with at least 10 characters.");
    const { error: createError } = await admin.auth.admin.createUser({
      email: invitation.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: invitation.display_name, invited_family_id: invitation.family_id },
    });
    if (createError) {
      if (createError.message.toLowerCase().includes("already")) throw new Error("This family login has already been created. Sign in with the name and password you chose.");
      throw createError;
    }
    return new Response(JSON.stringify({ ok: true, login_name: invitation.login_name, display_name: invitation.display_name }), { status: 200, headers: cors });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unable to create the family account." }), { status: 400, headers: cors });
  }
});
