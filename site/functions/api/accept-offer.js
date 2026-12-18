import { enabled, unavailable } from "./_launch.js";
// POST /api/accept-offer {sid, step: "upsell"|"downsell"}
// One-click off-session charge using the card saved by the base checkout.
const OFFER = {
  upsell:   { amount: 6000, price: "price_1UgGUOL2vjIEnjI5LowS2K8V", col: "upsell" },
  downsell: { amount: 1900, price: "price_1UgGUOL2vjIEnjI50hExBGXh", col: "downsell" },
};
async function stripeCall(env, method, path, data) {
  const r = await fetch("https://api.stripe.com" + path, {
    method,
    headers: { "authorization": "Bearer " + env.STRIPE_KEY,
               "content-type": "application/x-www-form-urlencoded" },
    body: data ? new URLSearchParams(data).toString() : null,
  });
  return { status: r.status, json: await r.json() };
}
export async function onRequestPost({ request, env }) {
  if (!enabled.offers) return unavailable();
  try {
    const { sid, step } = await request.json();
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
    if (!pi || !pi.customer || !pi.payment_method)
      return Response.json({ error: "Your card details were not found. Use 'No thanks' to continue to your downloads.", next: "/thanks.html?g=" + order.order_group });

    const charge = await stripeCall(env, "POST", "/v1/payment_intents", {
      amount: String(offer.amount), currency: "usd",
      customer: pi.customer, payment_method: pi.payment_method,
      off_session: "true", confirm: "true",
      "metadata[order_group]": order.order_group, "metadata[step]": step,
    });
    if (charge.json.status === "succeeded") {
      await env.DB.prepare(`UPDATE orders SET ${offer.col}=1 WHERE order_group=?`).bind(order.order_group).run();
      return Response.json({ ok: true, next: "/thanks.html?g=" + order.order_group });
    }
    // Card failed off-session: buyer keeps what they bought; route to thanks.
    return Response.json({ ok: false, error: "That charge did not go through - you were not charged. Continue to your downloads.", next: "/thanks.html?g=" + order.order_group });
  } catch (e) {
    return Response.json({ error: "Something went wrong. You were not charged for this offer." }, { status: 500 });
  }
}

export const onRequest = unavailable;
