// POST /api/create-checkout {bump} -> {url, g}
// Creates order_group, Stripe Checkout Session (test mode), D1 row.
const PRICES = {
  core: "price_1UgGUNL2vjIEnjI5nsM4HZAF",
  cards: "price_1UgGUOL2vjIEnjI5qXzIJrzo",
};
async function stripe(env, path, data) {
  const r = await fetch("https://api.stripe.com" + path, {
    method: "POST",
    headers: { "authorization": "Bearer " + env.STRIPE_KEY,
               "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data).toString(),
  });
  return { status: r.status, json: await r.json() };
}
import { rateLimit, tooMany, readJson } from "./_rl.js";
export async function onRequestPost({ request, env }) {
  try {
    if (!(await rateLimit(env, request, "checkout", 15, 600))) return tooMany();
    const body = await readJson(request);
    if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
    const bump = body.bump === true;
    const g = crypto.randomUUID();
    const base = env.BASE_URL;
    const data = {
      mode: "payment",
      customer_creation: "always",
      success_url: base + "/upsell.html?sid={CHECKOUT_SESSION_ID}",
      cancel_url: base + "/",
      client_reference_id: g,
      "line_items[0][price]": PRICES.core, "line_items[0][quantity]": "1",
      "payment_intent_data[setup_future_usage]": "off_session",
      "payment_intent_data[metadata][order_group]": g,
      "payment_intent_data[metadata][step]": "base",
      "metadata[order_group]": g, "metadata[step]": "base",
    };
    if (bump) { data["line_items[1][price]"] = PRICES.cards; data["line_items[1][quantity]"] = "1"; }
    const { status, json } = await stripe(env, "/v1/checkout/sessions", data);
    if (!json.id) return Response.json({ error: "Checkout could not be started." }, { status: 502 });
    await env.DB.prepare(
      "INSERT INTO orders(order_group,sid,bump,created_at) VALUES(?,?,?,?)")
      .bind(g, json.id, bump ? 1 : 0, new Date().toISOString()).run();
    return Response.json({ url: json.url, g });
  } catch (e) {
    return Response.json({ error: "Checkout could not be started." }, { status: 500 });
  }
}
