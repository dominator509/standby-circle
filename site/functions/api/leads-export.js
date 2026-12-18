import { enabled, unavailable } from "./_launch.js";
// GET /api/leads-export with x-admin-token -> CSV of every lead (portable list of record).
export async function onRequestGet({ request, env }) {
  if (!enabled.signup) return unavailable();
  if (!env.ADMIN_TOKEN || request.headers.get("x-admin-token") !== env.ADMIN_TOKEN) return new Response("no", { status: 404 });
  const { results } = await env.DB.prepare("SELECT email,status,source,created_at,confirmed_at,unsubscribed_at,consent_text FROM leads ORDER BY created_at").all();
  const q = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const head = "email,status,source,created_at,confirmed_at,unsubscribed_at,consent_text";
  const rows = results.map(r => [r.email, r.status, r.source, r.created_at, r.confirmed_at, r.unsubscribed_at, r.consent_text].map(q).join(","));
  return new Response([head, ...rows].join("\n"), { headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="standby-leads.csv"', "cache-control": "no-store" } });
}

export const onRequest = unavailable;
