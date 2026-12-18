import { enabled, unavailable } from "./_launch.js";
// GET /api/guide-pdf?sid=... -> the buyer's finished plan as a PDF.
import { paidService, makePdf } from "./_guide-lib.js";
export async function onRequestGet({ request, env }) {
  if (!enabled.guided) return unavailable();
  const sid = new URL(request.url).searchParams.get("sid") || "";
  const svc = await paidService(env, sid);
  if (!svc) return new Response("Order not found or not paid.", { status: 403 });
  const g = await env.DB.prepare("SELECT plan FROM guide WHERE sid=?").bind(sid).first();
  if (!g || !g.plan) return new Response("Your plan is not finished yet.", { status: 404 });
  const p = JSON.parse(g.plan);
  const s = (a) => (Array.isArray(a) ? a : []);
  const pdf = makePdf("My 48-Hour Backup Plan", [
    { h: "Task map", items: s(p.task_map).map(t => `${t.task || ""}: ${t.details || "Frequency and what done looks like: still to decide."}`) },
    { h: "First requests, in my words", items: s(p.requests).map(r => `To ${r.to || "helper"}: ${r.message || ""}`) },
    { h: "Honest gaps", items: s(p.gaps).map(String) },
    { h: "My next three actions", items: s(p.next_actions).slice(0, 3).map(String) },
    { h: "About this plan", items: ["Built with Standby Circle's AI planning guide (an AI assistant, not a person). It is planning help only."] },
  ]);
  return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="my-48-hour-backup-plan.pdf"', "cache-control": "private, no-store" } });
}

export const onRequest = unavailable;
