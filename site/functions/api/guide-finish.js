// POST /api/guide-finish {sid} -> builds the plan JSON from the conversation. PDF is served by /api/guide-pdf.
import { rateLimit, tooMany, readJson } from "./_rl.js";
import { paidService, systemPrompt, MODEL } from "./_guide-lib.js";
export async function onRequestPost({ request, env }) {
  if (!(await rateLimit(env, request, "guide-finish", 6, 600))) return tooMany();
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
  const { sid } = body;
  const svc = await paidService(env, sid);
  if (!svc) return Response.json({ error: "Order not found or not paid." }, { status: 403 });
  const g = await env.DB.prepare("SELECT * FROM guide WHERE sid=?").bind(sid).first();
  if (!g || !g.intake) return Response.json({ error: "Fill in the intake first." }, { status: 400 });
  const history = JSON.parse(g.transcript || "[]");
  if (history.filter(m => m.role === "user").length < 3) return Response.json({ error: "Talk through at least a few steps with the guide first." }, { status: 400 });
  const ask = `From the conversation so far, write the buyer's finished plan as JSON only, no other text. Shape: {"task_map":[{"task":"","details":""}],"requests":[{"to":"","message":""}],"gaps":[""],"next_actions":["","",""]}. Use only what the buyer said. Never include codes, passwords, numbers for access or key locations. Exactly three next_actions. Every task_map entry must have non-empty details: how often it happens and what done looks like, using only what the buyer said; if the buyer never said, write exactly \"Frequency and what done looks like: still to decide.\" Each request message is 2 to 4 friendly sentences in the buyer's voice: name every task that helper covers with its frequency and what done looks like, then thank them.`;
  let plan = null, dbg = '';
  for (let i = 0; i < 2 && !plan; i++) {
    try {
      const out = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: systemPrompt(JSON.parse(g.intake)) }, ...history.slice(-24), { role: "user", content: ask }],
        max_tokens: 1200,
      });
      let raw = out.response != null ? out.response : (out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content);
      dbg = typeof raw === 'string' ? raw.slice(0, 300) : typeof raw;
      let p = null;
      if (raw && typeof raw === 'object') p = raw;
      else { const m = String(raw || "").match(/\{[\s\S]*\}/); p = m && JSON.parse(m[0]); }
      if (p && Array.isArray(p.task_map) && Array.isArray(p.next_actions)) { p.task_map = p.task_map.map(t => ({ task: (t && t.task) || "", details: (t && String(t.details || "").trim()) || "Frequency and what done looks like: still to decide." })); plan = p; }
    } catch (e) { dbg = 'ERR ' + String(e && e.message).slice(0,200); }
  }
  if (!plan) return Response.json({ error: "Could not build the plan. Try again." }, { status: 503 });
  await env.DB.prepare("UPDATE guide SET plan=?, updated_at=? WHERE sid=?").bind(JSON.stringify(plan), new Date().toISOString(), sid).run();
  return Response.json({ ok: true });
}
