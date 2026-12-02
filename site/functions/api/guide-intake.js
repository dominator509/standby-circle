// POST /api/guide-intake {sid, tasks, helpers, unsure, ack}
import { rateLimit, tooMany, readJson } from "./_rl.js";
import { paidService, looksSecret, sendAlert } from "./_guide-lib.js";
export async function onRequestPost({ request, env }) {
  if (!(await rateLimit(env, request, "guide-intake", 20, 600))) return tooMany();
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
  const b = body;
  const svc = await paidService(env, b.sid);
  if (!svc) return Response.json({ error: "Order not found or not paid." }, { status: 403 });
  if (!b.ack) return Response.json({ error: "Please confirm you understand this session is guided by an AI." }, { status: 400 });
  const intake = { tasks: String(b.tasks || "").slice(0, 600), helpers: String(b.helpers || "").slice(0, 400), unsure: String(b.unsure || "").slice(0, 400) };
  if (!intake.tasks.trim()) return Response.json({ error: "Add at least one everyday task." }, { status: 400 });
  if (looksSecret(intake.tasks + " " + intake.helpers + " " + intake.unsure))
    return Response.json({ error: "Please remove codes, numbers, passwords or key locations. Describe tasks in general words." }, { status: 400 });
  const now = new Date().toISOString();
  const ex = await env.DB.prepare("SELECT alert_sent FROM guide WHERE sid=?").bind(b.sid).first();
  await env.DB.prepare("INSERT INTO guide(sid,intake,created_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(sid) DO UPDATE SET intake=excluded.intake, updated_at=excluded.updated_at")
    .bind(b.sid, JSON.stringify(intake), now, now).run();
  if (!ex || !ex.alert_sent) {
    const sent = await sendAlert(env, "New AI-guided session started (" + svc.offer + ")",
      "A buyer started the AI-guided plan session.\nOffer: " + svc.offer + "\nOrder: " + b.sid + "\nTasks: " + intake.tasks + "\n\nNo action needed unless they ask for a human.");
    if (sent) await env.DB.prepare("UPDATE guide SET alert_sent=1 WHERE sid=?").bind(b.sid).run();
  }
  return Response.json({ ok: true });
}
