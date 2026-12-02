// GET shows confirmation and unsubscribes; POST supports one-click List-Unsubscribe.
import { resendContact, page } from "./_leads-lib.js";
async function doIt(env, t) {
  if (!/^[a-f0-9]{20,64}$/.test(t || "")) return false;
  const row = await env.DB.prepare("SELECT * FROM leads WHERE token=?").bind(t).first();
  if (!row) return false;
  await env.DB.prepare("UPDATE leads SET status='unsubscribed', unsubscribed_at=? WHERE token=?").bind(new Date().toISOString(), t).run();
  if (env.LEADS_RESEND_KEY) await resendContact(env, "PATCH", row.email, { unsubscribed: true });
  return true;
}
export async function onRequestGet({ request, env }) {
  const ok = await doIt(env, new URL(request.url).searchParams.get("t"));
  return ok ? page("You are unsubscribed", "You will not get any more marketing emails from Standby Circle.") : page("Link not valid", "This unsubscribe link is not valid. Reply to any email from us and we will remove you.");
}
export async function onRequestPost({ request, env }) {
  const ok = await doIt(env, new URL(request.url).searchParams.get("t"));
  return new Response(ok ? "ok" : "not found", { status: ok ? 200 : 404 });
}
