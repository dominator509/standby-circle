import { enabled, unavailable } from "./_launch.js";
// GET /api/guide-state?sid=... -> {offer, intake?, transcript, hasPlan}; null intake means show the intake form.
import { paidService } from "./_guide-lib.js";
export async function onRequestGet({ request, env }) {
  if (!enabled.guided) return unavailable();
  const sid = new URL(request.url).searchParams.get("sid") || "";
  const svc = await paidService(env, sid);
  if (!svc) return Response.json({ error: "Order not found or not paid." }, { status: 403 });
  const g = await env.DB.prepare("SELECT * FROM guide WHERE sid=?").bind(sid).first();
  return Response.json({
    offer: svc.offer,
    intake: g && g.intake ? JSON.parse(g.intake) : null,
    transcript: g ? JSON.parse(g.transcript || "[]") : [],
    hasPlan: !!(g && g.plan),
  });
}

export const onRequest = unavailable;
