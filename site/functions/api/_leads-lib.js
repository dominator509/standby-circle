// Lead list helpers. List of record: D1 table `leads` (exportable). Mirror: Resend audience "Standby Circle leads".
export const AUDIENCE_ID = "7e7f8198-ab48-4a73-b62b-0880c1f6c2e0";
export const FROM = "Standby Circle <hello@standbycircle.com>";
export const FOOTER = "\n\n--\nStandby Circle, from DSW Enterprises, PO Box 4826, Spokane, WA 99220\nYou got this because you asked for it at the Standby Circle site. Unsubscribe: ";
export const CONSENT_TEXT = "I agree to get the free sample and occasional emails from Standby Circle. I can unsubscribe any time.";

// Test mode sends only to the Resend sink. Real addresses need a live Stripe key or LEADS_LIVE=1.
export function canSend(env, to) {
  const live = /^(sk|rk)_live_/.test(String(env.STRIPE_KEY || "")) || env.LEADS_LIVE === "1";
  return live || /@resend\.dev$/i.test(to);
}
export async function sendMail(env, { to, subject, text, unsubUrl }) {
  if (!env.LEADS_RESEND_KEY || !canSend(env, to)) return false;
  const headers = unsubUrl ? { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined;
  const body = text + (unsubUrl ? FOOTER + unsubUrl : "\n\n--\nStandby Circle, from DSW Enterprises, PO Box 4826, Spokane, WA 99220");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + env.LEADS_RESEND_KEY, "content-type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, text: body, headers, reply_to: (env.SUPPORT_REPLY_TO || "hello@standbycircle.com") }),
  });
  return r.ok;
}
export async function resendContact(env, method, email, payload) {
  const url = "https://api.resend.com/audiences/" + AUDIENCE_ID + "/contacts" + (method === "PATCH" ? "/" + encodeURIComponent(email) : "");
  const r = await fetch(url, { method, headers: { authorization: "Bearer " + env.LEADS_RESEND_KEY, "content-type": "application/json" },
    body: JSON.stringify(Object.assign({ email }, payload || {})) });
  try { return await r.json(); } catch (e) { return {}; }
}
export const page = (title, msg) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><link rel="stylesheet" href="/style.css"></head><body><section class="thanks-hero"><div class="wrap"><h1 style="font-size:clamp(26px,5vw,40px)">${title}</h1><p class="subhead">${msg}</p></div></section></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
