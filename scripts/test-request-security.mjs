#!/usr/bin/env node
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  allowedOrigin,
  isProductionLike,
  rateLimitClientKey,
  requestBodyTooLarge,
  setCorsHeaders
} = require("../lib/api/_request-security.js");
const {
  betaAccessRequired,
  createGrantToken,
  requestBetaGrant,
  verifyGrantToken
} = require("../lib/api/_beta-grants.js");

const ENV_KEYS = [
  "NODE_ENV",
  "VERCEL",
  "SONIC_TEST_DAILY_LIMIT",
  "SONIC_REQUIRE_DURABLE_RATE_LIMITS",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "VERCEL_ENV",
  "SONIC_ENV",
  "SONIC_AI_ALLOWED_ORIGINS",
  "SONIC_MUSIC_ALLOWED_ORIGINS",
  "SONIC_NATIVE_APP_ALLOWED_ORIGINS",
  "SONIC_ALLOW_ORIGINLESS_REQUESTS",
  "SONIC_BETA_ACCESS_CODES",
  "SONIC_BETA_ACCESS_SECRET",
  "SONIC_BETA_ACCESS_TTL_DAYS"
];
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function resetEnv(next = {}) {
  ENV_KEYS.forEach((key) => {
    delete process.env[key];
  });
  Object.entries(next).forEach(([key, value]) => {
    process.env[key] = value;
  });
}

function restoreEnv() {
  ENV_KEYS.forEach((key) => {
    delete process.env[key];
    if (originalEnv[key] !== undefined) process.env[key] = originalEnv[key];
  });
}

function req(headers = {}) {
  return { headers };
}

function res() {
  const headers = {};
  return {
    headers,
    end(value) { this.body = value; },
    hasHeader(name) { return Object.hasOwn(headers, name); },
    getHeader(name) { return headers[name]; },
    setHeader(name, value) {
      headers[name] = value;
    }
  };
}

try {
  resetEnv({ NODE_ENV: "production" });
  assert.equal(isProductionLike(), true, "NODE_ENV=production should be production-like");

  resetEnv({
    NODE_ENV: "production",
    SONIC_AI_ALLOWED_ORIGINS: "https://sonicsearch.app,https://www.sonicsearch.app"
  });
  assert.equal(
    allowedOrigin(req({ origin: "https://sonicsearch.app", host: "api.sonicsearch.app" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "configured production origin should be allowed"
  );
  assert.equal(
    allowedOrigin(req({ origin: "https://evil.example", host: "api.sonicsearch.app" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    false,
    "unconfigured production origin should be blocked"
  );
  assert.equal(
    allowedOrigin(req({ origin: "capacitor://localhost", host: "api.sonicsearch.app" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "native iOS Capacitor origin should be allowed in production"
  );
  assert.equal(
    allowedOrigin(req({ origin: "ionic://localhost", host: "api.sonicsearch.app" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "native iOS Ionic origin should be allowed in production"
  );
  assert.equal(
    allowedOrigin(req({ origin: "https://preview.example", host: "preview.example" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "same-host preview origin should be allowed"
  );
  assert.equal(
    allowedOrigin(req({ host: "api.sonicsearch.app" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    false,
    "originless production request should be blocked by default"
  );
  assert.equal(
    allowedOrigin(req({ host: "api.sonicsearch.app", "sec-fetch-site": "same-origin" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "same-origin browser request without Origin should be allowed"
  );

  const host = "sonicsearch.app";
  for (const origin of ["null", "", "*", ["https://sonicsearch.app"],
    "https://sonicsearch.app/path", "https://user@sonicsearch.app",
    "https://sonicsearch.app,https://untrusted.test", "http://sonicsearch.app",
    "https://sonicsearch.app:9443", "capacitor://localhost:8181",
    "capacitor://localhost/private", "https://sonicsearch.app.example", "http://localhost"]) {
    const input = req({ origin, host, "sec-fetch-site": "same-origin" });
    const response = res();
    setCorsHeaders(input, response);
    assert.equal(allowedOrigin(input), false);
    assert.equal(response.headers["Access-Control-Allow-Origin"], undefined);
  }
  for (const origin of ["capacitor://localhost", "ionic://localhost", "https://localhost",
    "https://sonicsearch.app"]) {
    const input = req({ origin, host });
    const response = res();
    setCorsHeaders(input, response);
    assert.equal(allowedOrigin(input), true);
    assert.equal(response.headers["Access-Control-Allow-Origin"], origin);
  }
  assert.equal(allowedOrigin(req({ host: "localhost:9876" })), false);
  assert.equal(allowedOrigin(req({ host, "sec-fetch-site": "same-site" })), false);
  assert.equal(allowedOrigin(req({ host, "sec-fetch-site": "cross-site" })), false);
  resetEnv({ NODE_ENV: "production", SONIC_ALLOW_ORIGINLESS_REQUESTS: "true",
    SONIC_NATIVE_APP_ALLOWED_ORIGINS: "ionic://localhost:8100" });
  assert.equal(allowedOrigin(req({ host })), true);
  assert.equal(allowedOrigin(req({ host, "sec-fetch-site": "cross-site" })), false);
  assert.equal(allowedOrigin(req({ host, origin: "null" })), false);
  assert.equal(allowedOrigin(req({ host, origin: "ionic://localhost:8100" })), true);
  assert.equal(allowedOrigin(req({ host, origin: "ionic://localhost:9100" })), false);

  resetEnv({ NODE_ENV: "development" });
  assert.equal(allowedOrigin(req({ host: "localhost:3000", origin: "http://localhost:3000" })), true);
  assert.equal(
    allowedOrigin(req({ host: "127.0.0.1:8794" }), ["SONIC_AI_ALLOWED_ORIGINS"]),
    true,
    "local development host should be allowed"
  );

  assert.equal(requestBodyTooLarge(req({ "content-length": "100" }), 99), true);
  assert.equal(requestBodyTooLarge(req({ "content-length": "100" }), 100), false);
  assert.equal(requestBodyTooLarge(req({}), 100), false);
  assert.equal(requestBodyTooLarge(req({ "content-length": "9, 10" }), 100), true);
  assert.equal(requestBodyTooLarge(req({ "content-length": "1", "transfer-encoding": "chunked" }), 100), true);
  assert.equal(requestBodyTooLarge({ headers: { "content-length": "1" }, body: "música" }, 6), true);
  assert.equal(requestBodyTooLarge({ headers: { "transfer-encoding": "chunked" }, body: "música" }, 7), false);
  assert.equal(requestBodyTooLarge({ body: Buffer.alloc(101) }, 100), true);
  assert.equal(requestBodyTooLarge({ body: { title: "á" } }, 13), true);
  assert.equal(requestBodyTooLarge({ body: { title: "á" } }, 14), false);
  assert.equal(requestBodyTooLarge({ get body() { throw Error("cannot parse"); } }, 100), true);

  resetEnv({ NODE_ENV: "production", SONIC_AI_ALLOWED_ORIGINS: "https://sonicsearch.app" });
  const corsRes = res();
  setCorsHeaders(req({ origin: "https://sonicsearch.app", host: "api.sonicsearch.app" }), corsRes, {
    originEnvNames: ["SONIC_AI_ALLOWED_ORIGINS"],
    methods: ["POST", "OPTIONS"],
    allowedHeaders: "Content-Type"
  });
  assert.equal(corsRes.headers["Access-Control-Allow-Origin"], "https://sonicsearch.app");
  assert.equal(corsRes.headers["Access-Control-Allow-Methods"], "POST, OPTIONS");
  assert.equal(corsRes.headers["Access-Control-Allow-Headers"], "Content-Type");
  assert.equal(corsRes.headers.Vary, "Origin");
  assert.equal(corsRes.headers["Cache-Control"], "private, no-store");
  assert.equal(corsRes.headers["X-Content-Type-Options"], "nosniff");
  corsRes.setHeader("Vary", "Accept-Encoding");
  corsRes.setHeader("Cache-Control", "public, max-age=60");
  setCorsHeaders(req({ host }), corsRes);
  setCorsHeaders(req({ host }), corsRes);
  assert.equal(corsRes.headers.Vary, "Accept-Encoding, Origin");
  assert.equal(corsRes.headers["Cache-Control"], "public, max-age=60");

  const first = "192.0.2.1", second = "192.0.2.2";
  const local = (ip, forwarded) => ({ socket: { remoteAddress: ip }, headers: { "x-forwarded-for": forwarded } });
  const localKey = rateLimitClientKey(local(first, second));
  assert.ok(localKey && !localKey.includes(first));
  assert.equal(rateLimitClientKey(local(first, first)), localKey);
  assert.equal(rateLimitClientKey(local(`::ffff:${first}`, second)), localKey);
  assert.notEqual(rateLimitClientKey(local(second, first)), localKey);
  assert.equal(rateLimitClientKey(req({ "x-real-ip": first })), "");
  resetEnv({ VERCEL_ENV: "production", SONIC_REQUIRE_DURABLE_RATE_LIMITS: "false", SONIC_TEST_DAILY_LIMIT: "1" });
  const client = (ip, agent) => req({ host, origin: `https://${host}`, "x-vercel-forwarded-for": ip,
    "x-forwarded-for": second, "user-agent": agent });
  assert.equal(rateLimitClientKey(client(first, "browser")), localKey);
  assert.equal(rateLimitClientKey(req({ "x-forwarded-for": first })), localKey);
  assert.equal(rateLimitClientKey(req({ "x-real-ip": first })), localKey);
  assert.equal(rateLimitClientKey(client("2001:db8::1", "one")), rateLimitClientKey(client("2001:0db8:0:0:0:0:0:1", "two")));
  assert.notEqual(rateLimitClientKey(client("2001:db8::1", "one")), rateLimitClientKey(client("2001:db8::2", "one")));
  assert.equal(rateLimitClientKey(req({ "x-forwarded-for": "unknown" })), "");

  // In-memory counters only. No provider, identity service or durable store.
  const { enforceOpenAiDailyBudget } = require("../lib/api/_openai");
  const { enforceDurableMusicDailyLimit } = require("../lib/api/_music-apis");
  const options = { feature: "fixture", dailyLimitEnv: "SONIC_TEST_DAILY_LIMIT" };
  for (const limit of [enforceOpenAiDailyBudget, enforceDurableMusicDailyLimit]) {
    const blocked = res();
    assert.equal(await limit(client(first, "one"), res(), options), true);
    assert.equal(await limit(client(first, "two"), blocked, options), false);
    assert.equal(blocked.statusCode, 429);
    assert.equal(await limit(client(second, "two"), res(), options), true);
  }
  const editOptions = { ...options, feature: "user-profile-edit", verifiedProfileId: "profile-a" };
  assert.equal(await enforceDurableMusicDailyLimit(client(first), res(), editOptions), true);
  assert.equal(await enforceDurableMusicDailyLimit(client(second), res(), editOptions), false);
  assert.equal(await enforceDurableMusicDailyLimit(client(first), res(), { ...editOptions, verifiedProfileId: "profile-b" }), true);


  resetEnv({
    NODE_ENV: "production",
    SONIC_BETA_ACCESS_CODES: "ALPHA-ONE",
    SONIC_BETA_ACCESS_SECRET: "test-secret-that-is-long-enough"
  });
  assert.equal(betaAccessRequired("track-metadata"), true, "protected APIs should require beta access in production by default");
  assert.equal(betaAccessRequired("waitlist"), false, "waitlist should stay public for new access requests");
  const grant = createGrantToken();
  assert.equal(Boolean(grant.token), true, "beta grant should include a signed token");
  assert.equal(verifyGrantToken(grant.token).ok, true, "signed beta grant should verify");
  assert.equal(
    requestBetaGrant(req({ "x-sonic-beta-token": grant.token })).ok,
    true,
    "beta grant should be accepted from request header"
  );
  assert.equal(
    requestBetaGrant(req({ cookie: `sonic_beta_access=${encodeURIComponent(grant.token)}` })).ok,
    true,
    "beta grant should be accepted from the access cookie"
  );
  assert.equal(verifyGrantToken(`${grant.token}tampered`).ok, false, "tampered beta grant should fail");

  const music = require("../lib/api/_music-apis");
  const ai = require("../lib/api/_openai");
  for (const status of [200, 400, 502]) {
    const payload = { ok: false, error: "provider_failed", detail: "private-failure", items: [] };
    for (const send of [r => music.sendJson(req(), r, status, payload), r => ai.sendJson(r, status, payload)]) {
      const response = res();
      send(response);
      assert.equal(response.statusCode, status);
      assert.deepEqual(JSON.parse(response.body), { ok: false, error: "provider_failed", items: [] });
      assert.equal(payload.detail, "private-failure");
    }
  }
  console.log("PASS request security tests");
} finally {
  restoreEnv();
}
