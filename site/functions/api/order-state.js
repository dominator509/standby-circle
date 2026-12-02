// GET /api/order-state?g=<order_group> or ?sid=<session>
// Returns purchased items + gated download links; triggers the merged delivery email once.
const CATALOG = {
  base:     { label: "My 48-Hour Backup Plan", amount: 39, files: [
    { name: "core-standard", label: "Backup Plan kit (standard edition)" },
    { name: "core-large", label: "Backup Plan kit (large-type edition)" } ] },
  bump:     { label: "Conversation Practice Cards", amount: 12, files: [
    { name: "cards", label: "Conversation Practice Cards" } ] },
  upsell:   { label: "Family & Friends Circle pack", amount: 60, files: [
    { name: "family-standard", label: "Family & Friends Circle (standard edition)" },
    { name: "family-large", label: "Family & Friends Circle (large-type edition)" } ] },
  downsell: { label: "Circle Starter Sheets", amount: 19, files: [
    { name: "sheets", label: "Circle Starter Sheets" } ] },
};
async function sendEmail(env, order) {
  const items = ["base"];
  if (order.bump) items.push("bump");
  if (order.upsell) items.push("upsell"); else if (order.downsell) items.push("downsell");
  const lines = items.map(k => {
    const c = CATALOG[k];
    const links = c.files.map(f => `${f.label}: ${env.BASE_URL}/api/file?g=${order.order_group}&p=${f.name}`).join("\n");
    return `${c.label} ($${c.amount})\n${links}`;
  });
  const body =
`Thanks for your order. Your downloads are below - save the files somewhere you'll find them again.

${lines.join("\n\n")}

First step: choose one ordinary task, write the dates and limits, and ask one person. Record their actual answer.

If anything's wrong with a file, reply to this email or write hello@standbycircle.com. Every product comes with a 14-day refund - just ask.

- DSW Enterprises, Standby Circle`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "authorization": "Bearer " + (env.ALERT_RESEND_KEY || env.RESEND_API_KEY), "content-type": "application/json" },
    body: JSON.stringify({
      from: "Standby Circle <orders@mail.standbycircle.com>",
      to: [order.email],
      subject: "Your Standby Circle order is ready",
      text: body,
    }),
  });
  return r.ok;
}
import { rateLimit, tooMany } from "./_rl.js";
export async function onRequestGet({ request, env }) {
  if (!(await rateLimit(env, request, "order-state", 60, 60))) return tooMany();
  const u = new URL(request.url);
  const g = u.searchParams.get("g"), sid = u.searchParams.get("sid");
  let order = null;
  if (g) order = await env.DB.prepare("SELECT * FROM orders WHERE order_group=?").bind(g).first();
  else if (sid) order = await env.DB.prepare("SELECT * FROM orders WHERE sid=?").bind(sid).first();
  if (!order) return Response.json({ error: "Order not found." }, { status: 404 });

  // Backfill buyer email + paid flag from Stripe if the webhook has not done it yet.
  if ((!order.email || !order.base_paid) && env.STRIPE_KEY) {
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions/" + order.sid,
      { headers: { "authorization": "Bearer " + env.STRIPE_KEY } });
    const sess = await r.json();
    const email = sess.customer_details && sess.customer_details.email;
    const paid = sess.payment_status === "paid" ? 1 : 0;
    await env.DB.prepare("UPDATE orders SET email=COALESCE(?,email), base_paid=? WHERE order_group=?")
      .bind(email, paid, order.order_group).run();
    order.email = order.email || email; order.base_paid = paid;
  }

  const items = [{ key: "base", ...CATALOG.base }];
  if (order.bump) items.push({ key: "bump", ...CATALOG.bump });
  if (order.upsell) items.push({ key: "upsell", ...CATALOG.upsell });
  else if (order.downsell) items.push({ key: "downsell", ...CATALOG.downsell });

  // Send the merged delivery email once per order.
  if (order.base_paid && order.email && !order.email_sent && (env.ALERT_RESEND_KEY || env.RESEND_API_KEY)) {
    // Claim first so two simultaneous page loads cannot send two emails; release if the send fails.
    const claim = await env.DB.prepare("UPDATE orders SET email_sent=1 WHERE order_group=? AND email_sent=0").bind(order.order_group).run();
    if (claim.meta && claim.meta.changes === 1) {
      const ok = await sendEmail(env, order);
      if (!ok) await env.DB.prepare("UPDATE orders SET email_sent=0 WHERE order_group=?").bind(order.order_group).run();
    }
  }

  return Response.json({
    items: items.map(i => ({ label: i.label, amount: i.amount })),
    total: items.reduce((t, i) => t + i.amount, 0),
    downloads: !order.base_paid ? [] : items.flatMap(i => i.files.map(f => ({
      label: f.label, url: `/api/file?g=${order.order_group}&p=${f.name}` }))),
  });
}
