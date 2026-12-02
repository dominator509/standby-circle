// Tiny D1 rate limiter. rateLimit(env, request, bucket, max, windowSec) -> true when the request is allowed.
// Keyed by client IP (CF-Connecting-IP) + bucket. Fails open if D1 errors, so a limiter fault never blocks a paying buyer.
export async function rateLimit(env, request, bucket, max, windowSec) {
  try {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const win = Math.floor(Date.now() / 1000 / windowSec);
    const key = bucket + ":" + ip + ":" + win;
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS rl(k TEXT PRIMARY KEY, n INTEGER, t INTEGER)").run();
    await env.DB.prepare("INSERT INTO rl(k,n,t) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1").bind(key, Math.floor(Date.now() / 1000)).run();
    const row = await env.DB.prepare("SELECT n FROM rl WHERE k=?").bind(key).first();
    if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM rl WHERE t<?").bind(Math.floor(Date.now() / 1000) - 86400).run();
    return !row || row.n <= max;
  } catch (e) { return true; }
}
export const tooMany = () => Response.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429, headers: { "retry-after": "60" } });
export async function readJson(request) { try { const b = await request.json(); return b && typeof b === "object" ? b : null; } catch (e) { return null; } }
