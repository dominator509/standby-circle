// TEMPORARY one-shot loader: POST /api/admin-file?name=<key> with x-admin-token header,
// raw PDF body. Removed from the project right after the initial file load.
export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_TOKEN || request.headers.get("x-admin-token") !== env.ADMIN_TOKEN)
    return new Response("no", { status: 404 });
  const name = new URL(request.url).searchParams.get("name");
  if (!/^[-a-z]+$/.test(name || "")) return new Response("bad name", { status: 400 });
  const data = await request.arrayBuffer();
  if (!data.byteLength) return new Response("empty", { status: 400 });
  await env.DB.prepare("INSERT OR REPLACE INTO files(name,data) VALUES(?,?)")
    .bind(name, data).run();
  return Response.json({ loaded: name, bytes: data.byteLength });
}
