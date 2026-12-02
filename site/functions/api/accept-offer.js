// POST /api/accept-offer {sid, step: "upsell"|"downsell"}
// One-click off-session charge using the card saved by the base checkout.
const OFFER = {
  upsell:   { amount: 6000, price: "price_1UgGUOL2vjIEnjI5LowS2K8V", col: "upsell" },
  downsell: { amount: 1900, price: "price_1UgGUOL2vjIEnjI50hExBGXh", col: "downsell" },
};
async function stripeCall(env, method, path, data, idem) {
  const r = await fetch("https://api.stripe.com" + path, {
    method,
    headers: Object.assign({ "authorization": "Bearer " + env.STRIPE_KEY,
               "content-type": "application/x-www-form-urlencoded" }, idem ? { "idempotency-key": idem } : {}),
    body: data ? new URLSearchParams(data).toString() : null,
  });
  return { status: r.status, json: await r.json() };
}
import { rateLimit, tooMany, readJson } from "./_rl.js";
export async function onRequestPost({ request, env }) {
  try {
    if (!(await rateLimit(env, request, "accept", 20, 600))) return tooMany();
    const body = await readJson(request);
    if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
    const { sid, step } = body;
    const offer = OFFER[step];
    if (!offer || !sid) return Response.json({ error: "Bad request." }, { status: 400 });
    const order = await env.DB.prepare("SELECT * FROM orders WHERE sid=?").bind(sid).first();
    if (!order) return Response.json({ error: "Order not found." }, { status: 404 });
    // Server-side mutual exclusion: upsell and downsell can never both be accepted.
    if (step === "upsell" && order.downsell) return Response.json({ error: "Offer no longer available.", next: "/thanks.html?g=" + order.order_group });
    if (step === "downsell" && order.upsell) return Response.json({ error: "Offer no longer available.", next: "/thanks.html?g=" + order.order_group });
    if (order[offer.col]) return Response.json({ next: "/thanks.html?g=" + order.order_group });

    const sess = (await stripeCall(env, "GET", "/v1/checkout/sessions/" + sid)).json;
    const pi = sess.payment_intent && (await stripeCall(env, "GET", "/v1/payment_intents/" + sess.payment_intent)).json;
    // The base purchase must really be paid before any one-click charge.
    if (sess.payment_status !== "paid" || !pi || pi.status !== "succeeded")
      return Response.json({ error: "Your order is not complete yet.", next: "/thanks.html?g=" + order.order_group });
    if (!pi.customer || !pi.payment_method)
      return Response.json({ error: "Your card details were not found. Use 'No thanks' to continue to your downloads.", next: "/thanks.html?g=" + order.order_group });

    // Atomic claim: only one request per order may charge, even if several arrive at once (double-click, retries, abuse).
    const claim = await env.DB.prepare("UPDATE orders SET offer_claim=? WHERE order_group=? AND offer_claim IS NULL AND upsell=0 AND downsell=0")
      .bind(step, order.order_group).run();
    if (!claim.meta || claim.meta.changes !== 1) return Response.json({ error: "Offer no longer available.", next: "/thanks.html?g=" + order.order_group });
    const charge = await stripeCall(env, "POST", "/v1/payment_intents", {
      amount: String(offer.amount), currency: "usd",
      customer: pi.customer, payment_method: pi.payment_method,
      off_session: "true", confirm: "true",
      "metadata[order_group]": order.order_group, "metadata[step]": step,
    }, "offer-" + order.order_group + "-" + step);
    if (charge.json.status === "succeeded") {
      await env.DB.prepare(`UPDATE orders SET ${offer.col}=1 WHERE order_group=?`).bind(order.order_group).run();
      return Response.json({ ok: true, next: "/thanks.html?g=" + order.order_group });
    }
    // Card failed off-session: release the claim so the buyer can still take the other offer, then route to thanks.
    await env.DB.prepare("UPDATE orders SET offer_claim=NULL WHERE order_group=?").bind(order.order_group).run();
    return Response.json({ ok: false, error: "That charge did not go through - you were not charged. Continue to your downloads.", next: "/thanks.html?g=" + order.order_group });
  } catch (e) {
    return Response.json({ error: "Something went wrong. You were not charged for this offer." }, { status: 500 });
  }
}
