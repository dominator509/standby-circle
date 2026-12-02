// GET /api/confirm?t=<token> -> confirms the lead, adds to the Resend audience, sends the gift email (sequence A1).
import { sendMail, resendContact, page } from "./_leads-lib.js";
// GET only shows a button. The confirmation itself needs a POST, so mail scanners and link previewers that open the link cannot confirm someone by accident.
export async function onRequestGet({ request }) {
  const t = new URL(request.url).searchParams.get("t") || "";
  if (!/^[a-f0-9]{20,64}$/.test(t)) return page("Link not valid", "This confirmation link is not valid.");
  return page("One more click", `Press the button to confirm your email and get the free sample.</p><form method="POST" action="/api/confirm?t=${t}" style="margin-top:18px"><button class="btn" type="submit" style="cursor:pointer">Yes, send me the sample</button></form><p class="subhead" style="display:none">`);
}
export async function onRequestPost({ request, env }) {
  const u = new URL(request.url), t = u.searchParams.get("t") || "";
  if (!/^[a-f0-9]{20,64}$/.test(t)) return page("Link not valid", "This confirmation link is not valid.");
  const row = await env.DB.prepare("SELECT * FROM leads WHERE token=?").bind(t).first();
  if (!row) return page("Link not valid", "This confirmation link is not valid.");
  if (row.status === "unsubscribed") return page("You are unsubscribed", "You unsubscribed earlier. Sign up again on the sample page if you want back in.");
  const first = row.status !== "confirmed";
  if (first) {
    const c = await resendContact(env, "POST", row.email, { unsubscribed: false });
    await env.DB.prepare("UPDATE leads SET status='confirmed', confirmed_at=?, contact_id=? WHERE token=?").bind(new Date().toISOString(), c && c.id || null, t).run();
    const unsub = u.origin + "/api/unsubscribe?t=" + t;
    await sendMail(env, {
      to: row.email, unsubUrl: unsub, subject: "Your Request Card and the worked example",
      text: "Hi,\n\nHere is the sample: one filled-in Request Card and the worked example for Marta, 41, one cat, no family nearby.\n\n" + u.origin + "/free/standby-request-card-sample.pdf\n\nRead Marta's card first. It is six lines long. It says what the task is, which days, what \"done\" looks like, and what she does not want a helper to do. That last line is what most people leave out, and it is the one that makes asking easier.\n\nOver the next two weeks I'll send a few short notes on how to do this without it turning into a big conversation.\n\nDSW Enterprises\nStandby Circle",
    });
  }
  return page("You are in", "Thanks for confirming. The sample is on its way to your inbox. Check spam if you do not see it in a few minutes.");
}
