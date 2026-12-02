// POST /api/guide-chat {sid, message} -> {reply}
import { rateLimit, tooMany, readJson } from "./_rl.js";
import { paidService, looksSecret, SECRET_REPLY, systemPrompt, MODEL } from "./_guide-lib.js";
export async function onRequestPost({ request, env }) {
  if (!(await rateLimit(env, request, "guide-chat", 80, 600))) return tooMany();
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
  const { sid, message } = body;
  const svc = await paidService(env, sid);
  if (!svc) return Response.json({ error: "Order not found or not paid." }, { status: 403 });
  const g = await env.DB.prepare("SELECT * FROM guide WHERE sid=?").bind(sid).first();
  if (!g || !g.intake) return Response.json({ error: "Fill in the intake first." }, { status: 400 });
  const msg = String(message || "").slice(0, 800).trim();
  if (!msg) return Response.json({ error: "Say something first." }, { status: 400 });
  if (looksSecret(msg)) return Response.json({ reply: SECRET_REPLY });
  const history = JSON.parse(g.transcript || "[]");
  if (history.length > 60) return Response.json({ reply: "We have covered a lot. Press \"Finish my plan\" to get your PDF." });
  history.push({ role: "user", content: msg });
  let reply;
  try {
    const out = await env.AI.run(MODEL, {
      messages: [{ role: "system", content: systemPrompt(JSON.parse(g.intake)) }, ...history.slice(-24)],
      max_tokens: 400,
    });
    reply = String(out.response != null ? out.response : (out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || "").trim();
  } catch (e) { return Response.json({ error: "The guide is busy. Try again in a moment." }, { status: 503 }); }
  if (!reply) return Response.json({ error: "The guide is busy. Try again in a moment." }, { status: 503 });
  history.push({ role: "assistant", content: reply });
  await env.DB.prepare("UPDATE guide SET transcript=?, updated_at=? WHERE sid=?").bind(JSON.stringify(history), new Date().toISOString(), sid).run();
  return Response.json({ reply });
}
