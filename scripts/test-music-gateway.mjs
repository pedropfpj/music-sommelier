#!/usr/bin/env node
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const originalClock = Date.now;
const originalEnv = process.env.VERCEL_ENV;
const originals = new Map();
const gatewayPath = require.resolve("../api/music.js");
let clock = 1_800_000_000_000;
let dispatched = 0;

try {
  process.env.VERCEL_ENV = "production";
  Date.now = () => clock;
  // Replace downstream handlers, keeping the actual router, identity and
  // response helpers. No provider, database or audio traffic is involved.
  const routes = require("../vercel.json").rewrites
    .map(({ destination }) => /^\/api\/music\?route=([a-z-]+)$/.exec(destination)?.[1])
    .filter(Boolean);
  for (const name of routes) {
    const path = require.resolve(`../lib/api/_${name}.js`);
    originals.set(path, require.cache[path]);
    require.cache[path] = {
      loaded: true,
      exports(req, res) {
        dispatched++;
        res.statusCode = req.method === "OPTIONS" ? 204 : 200;
        res.end(JSON.stringify({ handled: name }));
      }
    };
  }
  originals.set(gatewayPath, require.cache[gatewayPath]);
  delete require.cache[gatewayPath];
  const gateway = require(gatewayPath);

  async function invoke(route, { method = "GET", ip = "192.0.2.1", agent = "first", url = "/api/music" } = {}) {
    const req = {
      method, url, query: route === undefined ? {} : { route },
      headers: { host: "example.test", "x-vercel-forwarded-for": ip, "user-agent": agent }
    };
    const res = {
      headers: {},
      setHeader(key, value) { this.headers[key] = value; },
      end(body) { this.body = JSON.parse(body); }
    };
    await gateway(req, res);
    return res;
  }

  for (const route of routes) {
    const response = await invoke(route, { url: `/api/${route}?lang=pt`, ip: "192.0.2.20" });
    assert.equal(response.body.handled, route);
  }
  const url = "/api/music?route=news-feed";
  assert.equal((await invoke(undefined, { url })).body.handled, "news-feed");
  assert.equal((await invoke("news-feed", { url })).body.handled, "news-feed");

  const before = dispatched;
  for (const [route, rawUrl] of [
    [undefined], ["missing"], ["constructor"], ["toString"], ["__proto__"], [" news-feed "],
    [null], [{}], [["news-feed"]], [["news-feed", "waitlist"]], ["waitlist", url],
    [undefined, `${url}&route=news-feed`], ["news-feed", `${url}&route=waitlist`]
  ]) {
    const response = await invoke(route, { url: rawUrl });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.body, { error: "music_route_not_found" });
  }
  assert.equal(dispatched, before, "Invalid routes must never reach a handler");

  for (const [route, method, limit] of [
    ["admin-analytics", "GET", 12], ["news-editor", "POST", 12],
    ["beta-access", "POST", 6], ["privacy-requests", "POST", 4], ["waitlist", "POST", 4]
  ]) {
    assert.equal((await invoke(route, { method: "OPTIONS" })).statusCode, 204);
    for (let i = 0; i < limit; i++) {
      assert.equal((await invoke(route, { method })).statusCode, 200, route);
    }
    const beforeBlock = dispatched;
    const blocked = await invoke(route, { method: route === "news-editor" ? "PATCH" : method, agent: "second" });
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.headers["Retry-After"], "15");
    assert.equal(blocked.headers["Cache-Control"], "private, no-store");
    assert.deepEqual(blocked.body, { ok: false, error: "too_many_attempts" });
    assert.equal(dispatched, beforeBlock);
    assert.equal((await invoke(route, { method, ip: "192.0.2.2" })).statusCode, 200);
    assert.equal((await invoke(route, { method: "OPTIONS" })).statusCode, 204);
  }

  for (let i = 0; i < 20; i++) {
    for (const route of ["authorized-audio", "cover-art", "opening-slot", "news-feed", "news-editor", "privacy-requests"]) {
      assert.equal((await invoke(route)).statusCode, 200, route);
    }
    for (const route of ["discovery-exposure", "beta-events", "track-metadata"]) {
      assert.equal((await invoke(route, { method: "POST" })).statusCode, 200, route);
    }
    assert.equal((await invoke("waitlist", { method: "POST", ip: "" })).statusCode, 200);
  }
  clock += 14999;
  assert.equal((await invoke("waitlist", { method: "POST" })).headers["Retry-After"], "1");
  clock++;
  assert.equal((await invoke("waitlist", { method: "POST" })).statusCode, 200);
  console.log(`PASS music gateway: ${routes.length} rewrites, route validation, per-IP limits, expiry, discovery and audio exemptions`);
} finally {
  Date.now = originalClock;
  if (originalEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = originalEnv;
  for (const [path, original] of originals) {
    if (original) require.cache[path] = original;
    else delete require.cache[path];
  }
}
