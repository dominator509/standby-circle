// Shared helpers for the AI-guided session. Test mode: alerts go only to the sink.
export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// Confirms the Stripe session is paid for a plan/session purchase. Returns the services row or null.
export async function paidService(env, sid) {
  if (!sid) return null;
  const row = await env.DB.prepare("SELECT * FROM services WHERE sid=?").bind(sid).first();
  if (!row || row.offer === "annual") return null;
  if (!row.paid) {
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(sid), {
      headers: { authorization: "Bearer " + env.STRIPE_KEY } });
    const s = await r.json();
    if (s.status === "complete" && s.payment_status === "paid") {
      await env.DB.prepare("UPDATE services SET paid=1,email=? WHERE sid=?")
        .bind(s.customer_details && s.customer_details.email, sid).run();
      row.paid = 1; row.email = s.customer_details && s.customer_details.email;
    }
  }
  return row.paid ? row : null;
}

// Blocks messages that look like secrets so they are never stored or sent to the model.
export function looksSecret(text) {
  const t = String(text || "");
  return /(pass(word|code)|\bpin\b|door code|lock code|alarm code|combination|safe code|key (is|are) (under|in|behind)|hidden key|spare key|wifi password|ssn|social security|\b\d{4,}\b)/i.test(t);
}
export const SECRET_REPLY = "Please do not share codes, passwords, PINs, numbers or where a key is kept, here or anywhere in this plan. I did not save that message. Describe the task in general words instead, for example \"water the plants\" or \"bring in the mail\". You can arrange access privately with the person you ask.";

export function systemPrompt(intake) {
  return `You are the AI planning guide for Standby Circle's "My 48-Hour Backup Plan". You are an AI assistant, not a person. Say so in your first reply only, and again if asked; do not start every reply with it. You help the buyer finish a plan for a 48-hour absence: who covers which everyday tasks.
Rules: Never ask for or accept door codes, passwords, PINs, key locations or account numbers. Never become the helper or promise to do any task. No medical, legal, financial or care advice. This is planning help, not emergency monitoring. Keep replies under 120 words, plain English, one question at a time.
Work through four steps in order, saying which step you are on:
1. Task map: confirm each everyday task, how often, and what "done" looks like. Ordinary tasks only.
2. First requests: draft a friendly request message for each helper, in the buyer's own voice, naming each task with its frequency and what done looks like. Ask them to adjust the tone.
3. Honest gaps: name any task nobody is yet asked to cover, and any limit a helper stated.
4. Next three actions: the three smallest things to do in the next two days.
After step 4, tell the buyer to press "Finish my plan" to get the PDF.
Buyer intake (non-sensitive, written by the buyer):
Tasks: ${intake.tasks}
People they might ask: ${intake.helpers}
Unsure how to ask: ${intake.unsure}`;
}

export async function sendAlert(env, subject, text) {
  const key = env.ALERT_RESEND_KEY || env.RESEND_API_KEY;
  if (!key) return false;
  // Test mode: the Stripe key is a test key, so alerts only go to the sink. At launch ALERT_TO (the owner) is used.
  const live = String(env.STRIPE_KEY || "").startsWith("sk_" + "live_") || String(env.STRIPE_KEY || "").startsWith("rk_" + "live_");
  const to = live ? env.ALERT_TO : "delivered@resend.dev";
  if (!to) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ from: "Standby Circle <alerts@mail.standbycircle.com>", to: [to], subject, text }),
  });
  return r.ok;
}

// Minimal text PDF (Helvetica, US Letter). Latin-1 only.
export function makePdf(title, sections) {
  const clean = s => String(s == null ? "" : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7e]/g, "");
  const esc = s => clean(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const wrap = (s, n) => { const out = []; let line = ""; for (const w of clean(s).split(/\s+/)) { if ((line + " " + w).trim().length > n) { out.push(line); line = w; } else line = (line + " " + w).trim(); } if (line) out.push(line); return out; };
  const lines = []; // [text, size, bold]
  lines.push([title, 20, true], ["", 11, false]);
  for (const sec of sections) {
    lines.push([sec.h, 14, true]);
    for (const p of sec.items) { const w = wrap(p, 88); w.forEach((l, i) => lines.push([(i ? "   " : "- ") + l, 11, false])); }
    lines.push(["", 11, false]);
  }
  lines.push(["Planning help only. Not medical, legal, financial or care advice. Never put codes, passwords or key locations in this plan.", 9, false]);
  const pages = []; let cur = [], y = 740;
  for (const [t, size, bold] of lines) {
    const lh = size + 5;
    if (y - lh < 50) { pages.push(cur); cur = []; y = 740; }
    if (t) cur.push(`BT /${bold ? "F2" : "F1"} ${size} Tf 56 ${y} Td (${esc(t)}) Tj ET`);
    y -= lh;
  }
  pages.push(cur);
  const objs = [];
  const add = s => { objs.push(s); return objs.length; };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // pages placeholder
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const kids = [];
  for (const pg of pages) {
    const stream = pg.join("\n");
    const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const p = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${c} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> >>`);
    kids.push(p + " 0 R");
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}
