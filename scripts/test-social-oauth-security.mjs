// All authorization responses are fixtures. No OAuth, accounts or network calls.
import assert from "node:assert/strict";
import oauth from "../api/social-oauth-url.js";
import config from "../api/social-config.js";
import shared from "../lib/api/_social-oauth.js";

const root = "https://sonicsearch.app";
const native = "sonicsearch://auth/callback";
const google = "https://accounts.google.com/o/oauth2/auth?client_id=fixture";
const apple = "https://appleid.apple.com/auth/authorize?state=fixture123";
const original = globalThis.fetch;
const savedEnv = process.env;
process.env = {
  NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_URL: "test-deploy.vercel.app",
  SONIC_SOCIAL_ENABLED: "true", SUPABASE_URL: "https://fixture.example/",
  SUPABASE_AUTH_URL: "https://auth.sonicsearch.app", SUPABASE_ANON_KEY: "fixture"
};
const calls = [];
const redirect = url => new Response(null, { status: 302, headers: { Location: url } });
const normal = params => redirect(params.get("provider") === "google" ? google : apple);
let reply = normal;
globalThis.fetch = async (url, options) => {
  const u = new URL(url);
  calls.push({ u, options });
  return reply(u.searchParams);
};

async function request(handler, query, status, headers = {}) {
  const fields = new Headers();
  const res = {
    setHeader: (key, value) => fields.set(key, value),
    getHeader: key => fields.get(key),
    end(value) { this.payload = value ? JSON.parse(value) : null; }
  };
  await handler({ method: "GET", query, headers: { host: "sonicsearch.app", "sec-fetch-site": "same-origin", ...headers } }, res);
  assert.equal(res.statusCode, status, JSON.stringify(res.payload));
  assert.match(fields.get("cache-control"), /no-store/);
  assert.equal(fields.get("referrer-policy"), "no-referrer");
  return { fields, body: res.payload };
}

try {
  const playlist = { feature: "spotify-playlist" };
  assert.deepEqual((await request(config, playlist, 200)).body, { enabled: false });
  process.env.SPOTIFY_CLIENT_ID = "1".repeat(32);
  process.env.SPOTIFY_CLIENT_SECRET = "server-only";
  assert.deepEqual((await request(config, playlist, 200)).body, { enabled: true, clientId: "1".repeat(32) });
  process.env.SONIC_SPOTIFY_PLAYLIST_CLIENT_ID = "2".repeat(32);
  assert.deepEqual((await request(config, playlist, 200)).body, { enabled: true, clientId: "2".repeat(32) });
  for (const key of ["SONIC_SPOTIFY_ENABLED", "SONIC_SPOTIFY_PLAYLIST_ENABLED"]) {
    process.env[key] = "false";
    assert.deepEqual((await request(config, playlist, 200)).body, { enabled: false });
    delete process.env[key];
  }
  assert.equal(calls.length, 0);
  const web = root + "/?lang=pt&tab=search&track=abc#comments";
  const { body } = await request(oauth, { redirect_to: web }, 200);
  assert.deepEqual(body, { ok: true, provider: "google", url: google });
  assert.equal(calls.at(-1).u.searchParams.get("redirect_to"), web);
  const result = await request(oauth, {
    provider: "apple", redirect_to: native, redirect: "1",
    code_challenge: "a".repeat(43), code_challenge_method: "s256", state: "device-state"
  }, 302, { origin: "capacitor://localhost" });
  assert.equal(result.fields.get("location"), apple);
  assert.equal(calls.at(-1).u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(calls.at(-1).u.searchParams.get("redirect_to"), native);
  await request(oauth, { redirect_to: native }, 200, { origin: "https://localhost" });

  for (const redirect_to of [
    "http://sonicsearch.app", "http://localhost:3000", "https://www.sonicsearch.app:444",
    "https://guest@sonicsearch.app", "https://unrelated.example", native + "/other"
  ]) {
    await request(oauth, { redirect_to }, 200, { host: "unrelated.example", "x-forwarded-proto": "http" });
    assert.equal(calls.at(-1).u.searchParams.get("redirect_to"), root);
  }
  const count = calls.length;
  await request(oauth, { provider: "unknown" }, 400);
  await request(oauth, { code_challenge: "bad" }, 400);
  await request(oauth, { code_challenge_method: "plain", code_challenge: "z".repeat(64) }, 400);
  await request(oauth, { state: "short" }, 400);
  await request(oauth, {}, 403, { origin: "https://unrelated.example" });
  assert.equal(calls.length, count);

  const available = await request(config, {}, 200, { host: "www.sonicsearch.app", "x-forwarded-proto": "http" });
  assert.deepEqual(available.body.providers, ["google", "apple"]);
  assert.equal(calls.at(-1).u.searchParams.get("redirect_to"), "https://www.sonicsearch.app");
  assert.equal(available.body.supabaseAuthUrl, "https://fixture.example");
  assert.equal(available.body.supabaseAnonKey, "fixture");
  reply = () => redirect(apple);
  assert.deepEqual((await request(config, {}, 200)).body.providers, ["apple"]);
  for (const location of [apple, "https://accounts.google.com:444/auth", "https://guest@accounts.google.com/"]) {
    reply = () => redirect(location);
    const bad = await request(oauth, {}, 502);
    assert.equal(bad.fields.has("location"), false);
    assert.deepEqual(bad.body, { ok: false, error: "missing_google_redirect" });
  }
  reply = () => new Response('<a href="' + google + '&amp;state=fixture">OK</a>');
  assert.equal((await request(oauth, {}, 200)).body.url, google + "&state=fixture");
  reply = () => new Response("é".repeat(33000) + '<a href="' + google + '">OK</a>');
  await request(oauth, {}, 502);
  reply = () => new Response('{"msg":"internal-only"}', { status: 400 });
  assert.deepEqual((await request(oauth, {}, 502)).body, { ok: false, error: "missing_google_redirect" });
  reply = () => { throw Error("internal-only"); };
  assert.deepEqual((await request(oauth, {}, 502)).body, { ok: false, error: "oauth_url_failed" });
  assert.deepEqual((await request(config, {}, 200)).body.providers, ["google", "apple"]);
  for (const { u, options } of calls) {
    assert.equal(u.origin, "https://fixture.example");
    assert.equal(u.pathname, "/auth/v1/authorize");
    assert.equal(options.redirect, "manual");
    assert.ok(options.signal instanceof AbortSignal);
  }
  process.env.SUPABASE_URL = "http://fixture.example";
  await request(oauth, {}, 503);
  assert.equal((await request(config, {}, 200)).body.enabled, false);
  assert.equal(shared.requestOrigin({ headers: { host: "test-deploy.vercel.app" } }), "https://test-deploy.vercel.app");
  process.env.SONIC_SOCIAL_ALLOWED_REDIRECTS = "sonicbeta://auth/callback";
  assert.equal(shared.safeRedirectTo({}, "sonicbeta://auth/callback"), "sonicbeta://auth/callback");
  process.env.NODE_ENV = process.env.VERCEL_ENV = "development";
  assert.equal(shared.safeRedirectTo({}, "http://localhost:3000/path"), "http://localhost:3000/path");
  assert.equal(shared.requestOrigin({ headers: { host: "localhost.other.example" } }), root);
  console.log("Passed: social sign-in redirects, config, native/web compatibility, PKCE, bounded replies, error privacy");
} finally {
  globalThis.fetch = original;
  process.env = savedEnv;
}
