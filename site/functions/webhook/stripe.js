// POST /webhook/stripe - verifies the Stripe signature, updates order state.
// The signing secret is created after deploy (option (i)): endpoint URL is this route.
async function verifyStripe(payload, sigHeader, secret) {
  const parts = Object.fromEntries(sigHeader.split(",").map(s => s.split("=")));
  const t = parts.t, v1 = Array.isArray(parts.v1) ? parts.v1[0] : parts.v1;
  if (!t || !v1) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + payload));
  const hex = [...new Uint8Array(signed)].map(b => b.toString(16).padStart(2, "0")).join("");
  return hex === v1;
}
export async function onRequestPost({ request, env }) {
  const body = await request.text();
  if (env.STRIPE_WEBHOOK_SECRET) {
    const ok = await verifyStripe(body, request.headers.get("stripe-signature") || "", env.STRIPE_WEBHOOK_SECRET);
    if (!ok) return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(body);
  // Idempotency: one row per event id.
  try {
    await env.DB.prepare("INSERT INTO events(event_id,created_at) VALUES(?,?)")
      .bind(event.id, new Date().toISOString()).run();
  } catch (e) { return Response.json({ duplicate: true }); }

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
  return Response.json({ received: true });
}
