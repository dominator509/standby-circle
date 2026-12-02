// POST /api/create-service-checkout {offer: "plan"|"session"|"annual"} -> {url}
// Test mode. Guided Plan $149 and session $110 are one-time; Keep It Current is $49/year.
const OFFERS = {
  plan:    { price: "price_1UgGUPL2vjIEnjI5ovghU50G", mode: "payment" },
  session: { price: "price_1UgGUPL2vjIEnjI55n1SJZHN", mode: "payment" },
  annual:  { price: "price_1UgGUPL2vjIEnjI5MYYpIwVR", mode: "subscription" },
};
import { rateLimit, tooMany, readJson } from "./_rl.js";
export async function onRequestPost({ request, env }) {
  try {
    if (!(await rateLimit(env, request, "svc-checkout", 15, 600))) return tooMany();
    const body = await readJson(request);
    if (!body) return Response.json({ error: "Bad request." }, { status: 400 });
    const { offer, preview } = body;
    if ((offer === "plan" || offer === "session") && !(env.GUIDED_PREVIEW_KEY && preview === env.GUIDED_PREVIEW_KEY) && env.GUIDED_ENABLED !== "1") return Response.json({ error: "Not available yet." }, { status: 403 });
    const o = OFFERS[offer];
    if (!o) return Response.json({ error: "Unknown offer." }, { status: 400 });
    const data = {
      mode: o.mode,
      success_url: env.BASE_URL + "/booked.html?sid={CHECKOUT_SESSION_ID}",
      cancel_url: env.BASE_URL + "/guided.html",
      "line_items[0][price]": o.price, "line_items[0][quantity]": "1",
      "metadata[offer]": offer,
    };
    if (o.mode === "payment") data.customer_creation = "always";
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: "Bearer " + env.STRIPE_KEY, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(data).toString(),
    });
    const j = await r.json();
    if (!j.id) return Response.json({ error: "Checkout could not be started." }, { status: 502 });
    await env.DB.prepare("INSERT INTO services(sid,offer,created_at) VALUES(?,?,?)")
      .bind(j.id, offer, new Date().toISOString()).run();
    return Response.json({ url: j.url });
  } catch (e) {
    return Response.json({ error: "Checkout could not be started." }, { status: 500 });
  }
}
