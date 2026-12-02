// POST /webhook/stripe - verifies the Stripe signature, updates order state.
// The signing secret is created after deploy (option (i)): endpoint URL is this route.
async function verifyStripe(payload, sigHeader, secret) {
  let t = null; const v1s = [];
  for (const part of String(sigHeader || "").split(",")) {
    const i = part.indexOf("="); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t") t = v; else if (k === "v1") v1s.push(v);
  }
  if (!t || !v1s.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // replay window: 5 minutes
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + payload));
  const hex = [...new Uint8Array(signed)].map(b => b.toString(16).padStart(2, "0")).join("");
  const eq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  return v1s.some(v => eq(hex, v)); // constant-time compare; any v1 (secret rotation sends two)
}
export async function onRequestPost({ request, env }) {
  const body = await request.text();
  // Fail closed: with no signing secret configured, nothing is accepted.
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response("webhook not configured", { status: 503 });
  const ok = await verifyStripe(body, request.headers.get("stripe-signature") || "", env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return new Response("bad signature", { status: 400 });
  let event; try { event = JSON.parse(body); } catch (e) { return new Response("bad json", { status: 400 }); }
  if (!event || !event.id) return new Response("bad event", { status: 400 });
  // Idempotency: one row per event id. The row is removed again if processing fails, so Stripe's retry is not lost.
  try {
    await env.DB.prepare("INSERT INTO events(event_id,created_at) VALUES(?,?)")
      .bind(event.id, new Date().toISOString()).run();
  } catch (e) { return Response.json({ duplicate: true }); }
  try {
  const obj = event.data && event.data.object;
  const g = obj && obj.metadata && obj.metadata.order_group;
  if (g) {
    if (event.type === "checkout.session.completed") {
      await env.DB.prepare("UPDATE orders SET base_paid=1, email=COALESCE(?,email) WHERE order_group=?")
        .bind(obj.customer_details && obj.customer_details.email, g).run();
    } else if (event.type === "payment_intent.succeeded" && (obj.metadata.step === "upsell" || obj.metadata.step === "downsell")) {
      const col = obj.metadata.step;
      await env.DB.prepare(`UPDATE orders SET ${col}=1 WHERE order_group=?`).bind(g).run();
    } else if (event.type === "charge.refunded") {
      await env.DB.prepare("UPDATE orders SET refunded=1 WHERE order_group=?").bind(g).run();
    }
  }
  } catch (e) {
    await env.DB.prepare("DELETE FROM events WHERE event_id=?").bind(event.id).run();
    return new Response("processing error", { status: 500 });
  }
  return Response.json({ received: true });
}
