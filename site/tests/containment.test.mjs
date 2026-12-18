import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { test } from "node:test";
import { onRequest as api } from "../functions/api/_middleware.js";
import { onRequest as webhook } from "../functions/webhook/_middleware.js";

const routes = ["accept-offer", "subscribe", "confirm", "leads-export", "create-service-checkout", "service-state",
  "guide-intake", "guide-chat", "guide-finish", "guide-state", "guide-pdf"];
const mustNot = () => { throw new Error("Unexpected call"); };
const envTrap = new Proxy({}, { get: mustNot });

for (const route of routes) {
  test(`${route}: unavailable without processing`, { concurrency: false }, async t => {
    t.mock.method(globalThis, "fetch", mustNot);
    const mod = await import(`../functions/api/${route}.js`);
    for (const method of ["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"]) {
      const handler = mod[`onRequest${method[0]}${method.slice(1).toLowerCase()}`] ?? mod.onRequest;
      const request = new Request("https://staging.example/?preview=example&enabled=1", {
        method, ...(!["GET", "HEAD"].includes(method) && { body: '{"offer":"annual","preview":"example"}' }),
      });
      for (const key of ["json", "text", "formData", "arrayBuffer", "blob"]) {
        Object.defineProperty(request, key, { get: mustNot });
      }
      Object.defineProperty(request, "body", { get: mustNot });
      const result = await handler({ request, env: envTrap });
      assert.equal(result.status, 404, method);
      assert.equal(result.headers.get("cache-control"), "no-store");
      assert.equal(request.bodyUsed, false);
    }
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test("static output keeps the scope and staging settings", async () => {
  const root = new URL("../public/", import.meta.url);
  const entries = await readdir(root);
  assert.ok((await readdir(root, { recursive: true })).every(name => !/\.pdf$/i.test(name)));
  const html = entries.filter(entry => entry.endsWith(".html")).sort();
  assert.deepEqual(html, ["404.html", "free-sample.html", "index.html"]);
  for (const filename of html) {
    const page = await readFile(new URL(filename, root), "utf8");
    assert.match(page, /name="robots" content="noindex/);
    assert.doesNotMatch(page, /<form|<script|\/api\/|\.pdf|checkout|\$\d|guided\.html/i);
    if (filename !== "404.html") {
      const external = [...page.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(([, href]) => href);
      assert.deepEqual(external, ["https://payhip.com/b/IGqD9"]);
    }
  }
  assert.match(await readFile(new URL("robots.txt", root), "utf8"), /Disallow: \//);
  for (const file of ["assets/", "free/standby-request-card-sample.pdf", "live-alone-backup-plan.html"]) {
    await assert.rejects(stat(new URL(file, root)), { code: "ENOENT" });
  }
  await assert.rejects(stat(new URL("../functions/api/admin-file.js", root)), { code: "ENOENT" });
});

test("existing opt-out route still handles a missing token", async () => {
  const { onRequestGet, onRequestPost } = await import("../functions/api/unsubscribe.js");
  assert.match(await (await onRequestGet({ request: new Request("https://staging.example/api/unsubscribe"), env: envTrap })).text(), /Link not valid/);
  assert.equal((await onRequestPost({ request: new Request("https://staging.example/api/unsubscribe", { method: "POST" }), env: envTrap })).status, 404);
});

test("staging scope stops requests before handlers run", async () => {
  for (const route of routes.concat(["create-checkout", "order-state", "file", "admin-file"])) {
    for (const method of ["GET", "POST", "HEAD", "OPTIONS", "PUT"]) {
      const request = new Request(`https://staging.example/api/${route}?preview=example`, { method });
      assert.equal((await api({ request, env: envTrap, next: mustNot })).status, 404);
    }
  }
  for (const method of ["GET", "POST", "HEAD", "OPTIONS", "PUT"]) {
    const request = new Request("https://staging.example/webhook/stripe", { method });
    assert.equal((await webhook({ request, env: envTrap, next: mustNot })).status, 404);
  }
});

test("only the legacy opt-out methods pass the staging API boundary", async () => {
  for (const method of ["GET", "POST", "HEAD", "PUT"]) {
    const request = new Request("https://staging.example/api/unsubscribe?t=fixture", { method });
    const result = await api({ request, env: envTrap, next: () => new Response(null, { status: 204 }) });
    assert.equal(result.status, ["GET", "POST"].includes(method) ? 204 : 404);
  }
});

test("opt-out still suppresses an existing record without creating a lead", async t => {
  const calls = [];
  const env = {
    DB: { prepare(sql) { return { bind(...args) { return {
      first() { calls.push([sql, args]); return { email: "person@example.invalid" }; },
      run() { calls.push([sql, args]); },
    }; } }; } },
  };
  t.mock.method(globalThis, "fetch", mustNot);
  const { onRequestPost } = await import("../functions/api/unsubscribe.js");
  const token = "a".repeat(30);
  const request = new Request(`https://staging.example/api/unsubscribe?t=${token}`, { method: "POST" });
  const res = await api({ request, env, next: () => onRequestPost({ request, env }) });
  assert.equal(res.status, 200);
  assert.deepEqual(calls.map(([, args]) => args.at(-1)), [token, token]);
  assert.match(calls[0][0], /^SELECT/);
  assert.match(calls[1][0], /^UPDATE leads SET status='unsubscribed'/);
  assert.equal(fetch.mock.callCount(), 0);
});
