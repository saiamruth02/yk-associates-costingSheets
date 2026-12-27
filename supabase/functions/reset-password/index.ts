import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: cors });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return reply(405, "Method not allowed");

  const url = Deno.env.get("SUPABASE_URL");
  const namedKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret && namedKeys) {
    try { secret = JSON.parse(namedKeys).default; } catch { return reply(500, "Server configuration unavailable"); }
  }
  const authorization = request.headers.get("Authorization") || "";
  if (!url || !secret || !authorization.startsWith("Bearer ")) return reply(401, "Sign-in required");

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: identityError } = await admin.auth.getUser(authorization.slice(7));
  if (identityError || !identity.user) return reply(401, "Sign-in required");

  const { data: actor, error: actorError } = await admin.from("yk_staff")
    .select("role,approved").eq("user_id", identity.user.id).maybeSingle();
  if (actorError || !actor?.approved || actor.role !== "super_admin") return reply(403, "Access denied");

  let body: { userId?: unknown; password?: unknown };
  try { body = await request.json(); } catch { return reply(400, "Invalid request"); }
  if (typeof body.userId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.userId) ||
      typeof body.password !== "string" || body.password.length < 8 || body.password.length > 72) {
    return reply(400, "Enter a password of 8 to 72 characters");
  }
  if (body.userId === identity.user.id) return reply(403, "Cannot reset your own password here");
  const { data: target, error: targetError } = await admin.from("yk_staff")
    .select("is_owner").eq("user_id", body.userId).maybeSingle();
  if (targetError || !target || target.is_owner) return reply(403, "Access denied");

  const { error } = await admin.auth.admin.updateUserById(body.userId, { password: body.password });
  if (error) return reply(500, "Could not reset password");
  return reply(200, "Password updated");
});
