// POST /api/subscribe {email, hp} -> double opt-in: stores a pending lead and emails a confirm link.
import { sendMail, canSend, CONSENT_TEXT } from "./_leads-lib.js";
import { rateLimit, tooMany } from "./_rl.js";
export async function onRequestPost({ request, env }) {
  // Per-IP: 5 signups an hour, 20 a day. Stops the form being used to mail strangers or burn the sending quota.
  if (!(await rateLimit(env, request, "sub-h", 5, 3600)) || !(await rateLimit(env, request, "sub-d", 20, 86400))) return tooMany();
  let b = {}; try { b = await request.json(); } catch (e) {}
  const email = String(b.email || "").trim().toLowerCase();
  if (b.hp) return Response.json({ ok: true }); // honeypot: pretend success
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  const now = new Date().toISOString();
  let row = await env.DB.prepare("SELECT * FROM leads WHERE email=?").bind(email).first();
  if (row && row.status === "confirmed") return Response.json({ ok: true, message: "Check your inbox for the confirmation link." }); // same answer as a new signup: no way to probe who is on the list
  if (row && row.last_sent_at && Date.now() - Date.parse(row.last_sent_at) < 120000) return Response.json({ ok: true, message: "Check your inbox for the confirmation link." });
  const token = row && row.token ? row.token : crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  await env.DB.prepare("INSERT INTO leads(email,token,status,source,consent_text,created_at) VALUES(?,?,'pending',?,?,?) ON CONFLICT(email) DO UPDATE SET token=excluded.token, status=CASE WHEN status='unsubscribed' THEN 'pending' ELSE status END")
    .bind(email, token, String(b.source || "free-sample").slice(0, 40), CONSENT_TEXT, now).run();
  if (!canSend(env, email)) return Response.json({ ok: true, message: "Test mode: saved, but no email is sent to real addresses yet." });
  const link = new URL(request.url).origin + "/api/confirm?t=" + token;
  const ok = await sendMail(env, {
    to: email, subject: "Confirm your free sample from Standby Circle",
    text: "Hi,\n\nOne click to confirm and I'll send the free sample (one Request Card, filled in, plus the worked example):\n\n" + link + "\n\nIf you did not ask for this, ignore this email and nothing else will happen.\n\nDSW Enterprises\nStandby Circle",
  });
  if (ok) await env.DB.prepare("UPDATE leads SET last_sent_at=? WHERE email=?").bind(now, email).run();
  return Response.json(ok ? { ok: true, message: "Check your inbox for the confirmation link." } : { error: "Could not send the email. Try again in a moment." }, { status: ok ? 200 : 502 });
}
