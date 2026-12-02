// GET /api/file?g=<order_group>&p=<file key>
// Streams a product PDF only if that order bought the matching step.
const STEP_OF = {
  "core-standard": "base", "core-large": "base",
  "cards": "bump",
  "family-standard": "upsell", "family-large": "upsell",
  "sheets": "downsell",
};
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const g = u.searchParams.get("g"), p = u.searchParams.get("p");
  const step = STEP_OF[p];
  if (!g || !step) return new Response("Not found", { status: 404 });
  const order = await env.DB.prepare("SELECT * FROM orders WHERE order_group=?").bind(g).first();
  if (!order) return new Response("Not found", { status: 404 });
  const bought = step === "base" ? order.base_paid
    : step === "bump" ? order.bump
    : step === "upsell" ? order.upsell
    : order.downsell;
  if (!bought || order.refunded) return new Response("Not found", { status: 404 });
  const row = await env.DB.prepare("SELECT data FROM files WHERE name=?").bind(p).first();
  if (!row) return new Response("Not found", { status: 404 });
  let bytes = row.data;
  if (typeof bytes === "string" && /^\d+,\d+,\d+,/.test(bytes)) bytes = new Uint8Array(bytes.split(",").map(Number));
  else if (Array.isArray(bytes)) bytes = new Uint8Array(bytes);
  else if (bytes && bytes.byteLength === undefined && typeof bytes === "object") bytes = new Uint8Array(Object.values(bytes));
  return new Response(bytes, {
    headers: { "content-type": "application/pdf",
               "content-disposition": `attachment; filename="standby-circle-${p}.pdf"`,
               "cache-control": "private, no-store" },
  });
}
