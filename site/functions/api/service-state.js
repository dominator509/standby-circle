// GET /api/service-state?sid=... -> confirms payment with Stripe, records it, returns what the booked page needs.
// POST /api/service-state {sid, preferred_times, notes} -> saves the booking/enrollment intake for a paid session.
async function getSession(env, sid) {
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(sid), {
    headers: { authorization: "Bearer " + env.STRIPE_KEY } });
  return r.json();
}
async function sync(env, sid) {
  const row = await env.DB.prepare("SELECT * FROM services WHERE sid=?").bind(sid).first();
  if (!row) return null;
  const s = await getSession(env, sid);
  const paid = s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required");
  if (paid && !row.paid) {
    await env.DB.prepare("UPDATE services SET paid=1,email=?,subscription=? WHERE sid=?")
      .bind(s.customer_details && s.customer_details.email, s.subscription || null, sid).run();
  }
  return await env.DB.prepare("SELECT * FROM services WHERE sid=?").bind(sid).first();
}
import { rateLimit, tooMany, readJson } from "./_rl.js";
export async function onRequestGet({ request, env }) {
  if (!(await rateLimit(env, request, "svc-state", 60, 60))) return tooMany();
  const sid = new URL(request.url).searchParams.get("sid") || "";
  const row = sid && await sync(env, sid);
  if (!row) return Response.json({ error: "Order not found." }, { status: 404 });
  return Response.json({ offer: row.offer, paid: !!row.paid, intake: !!row.intake_at });
}
export async function onRequestPost({ request, env }) {
  if (!(await rateLimit(env, request, "svc-intake", 20, 600))) return tooMany();
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
  const { sid, preferred_times, notes } = body;
  const row = sid && await sync(env, sid);
  if (!row || !row.paid) return Response.json({ error: "Payment not confirmed." }, { status: 403 });
  if (row.offer === "annual") return Response.json({ error: "No intake needed." }, { status: 400 });
  await env.DB.prepare("UPDATE services SET preferred_times=?,notes=?,intake_at=? WHERE sid=?")
    .bind(String(preferred_times || "").slice(0, 500), String(notes || "").slice(0, 1000), new Date().toISOString(), sid).run();
  return Response.json({ ok: true });
}
