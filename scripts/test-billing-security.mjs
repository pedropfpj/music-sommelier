#!/usr/bin/env node

import assert from "node:assert/strict";
import { createRequire } from "node:module";

// Standalone contract tests. All SDKs and network calls are replaced before
// loading the handlers. No developer environment or real accounts are used.
const require = createRequire(import.meta.url);
const userId = "12345678-1234-4321-8123-123456789abc";
const trace = "invalid signature: private provider diagnostics";
const web = "https://sonicsearch.app";
const ios = "capacitor://localhost";
const android = "https://localhost";
const requests = [];
let checkout, portal, stripeBody, membership, eventUpdate;
let claim = true;
let paymentError = false;
let eventType = "test.event";

process.env = {
  VERCEL_ENV: "production",
  SONIC_BILLING_ENABLED: "true", SONIC_COMMERCIAL_RELEASE_APPROVED: "true",
  SONIC_STRIPE_WEBHOOKS_ENABLED: "true", SONIC_PREMIUM_TRIAL_DAYS: "0",
  STRIPE_SECRET_KEY: "test", STRIPE_WEBHOOK_SECRET: "test",
  STRIPE_PREMIUM_MONTHLY_PRICE_ID: "monthly", STRIPE_PREMIUM_YEARLY_PRICE_ID: "yearly",
  SUPABASE_URL: "https://db.invalid", SUPABASE_ANON_KEY: "test", SUPABASE_SERVICE_ROLE_KEY: "test",
  APPLE_APP_ID: "123456"
};

class FakeStripe {
  static errors = { StripeSignatureVerificationError: class extends Error {} };
  prices = { retrieve: async () => ({ currency: "brl", unit_amount: 990 }) };
  checkout = { sessions: { create: async data => {
    checkout = data;
    if (paymentError) throw new Error(trace);
    return { url: "https://checkout.invalid/" };
  } } };
  billingPortal = { sessions: { create: async data => {
    portal = data;
    return { url: "https://portal.invalid/" };
  } } };
  webhooks = { constructEvent: (body, signature) => {
    stripeBody = body;
    if (signature !== "test") throw new FakeStripe.errors.StripeSignatureVerificationError(trace);
    return { id: "event", type: eventType, data: { object: { subscription: "test-sub" } } };
  } };
  subscriptions = { retrieve: async () => { throw new Error(trace); } };
}

class FakeVerifier {
  async verifyAndDecodeTransaction(value) {
    return {
      appAccountToken: value === "other" ? "12445678-1234-4321-8123-123456789abc" : userId,
      productId: "app.sonicsearch.ios.premium.monthly", expiresDate: Date.now() + 60000
    };
  }
  async verifyAndDecodeNotification(value) {
    if (value !== "test") throw new Error(trace);
    return { notificationUUID: "notification", data: { signedTransactionInfo: "test" } };
  }
}

require.cache[require.resolve("stripe")] = { loaded: true, exports: FakeStripe };
require.cache[require.resolve("@apple/app-store-server-library")] = {
  loaded: true,
  exports: { Environment: { PRODUCTION: "Production", SANDBOX: "Sandbox" }, SignedDataVerifier: FakeVerifier }
};
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  requests.push({ url, options });
  if (url.pathname === "/auth/v1/user") return Response.json({ id: userId });
  if (url.pathname.endsWith("/sonic_plans")) return Response.json([]);
  if (url.pathname.endsWith("/sonic_memberships")) {
    if (options.method === "POST") {
      [membership] = JSON.parse(options.body);
      return Response.json([membership]);
    }
    return Response.json([{ provider: "stripe", provider_customer_ref: "customer", plan_code: "free" }]);
  }
  if (url.pathname.endsWith("/claim_sonic_billing_event")) return Response.json(claim);
  if (url.pathname.endsWith("/sonic_billing_events")) {
    eventUpdate = JSON.parse(options.body);
    return new Response(null, { status: 204 });
  }
  throw new Error("Unexpected network request");
};

const billing = require("../api/billing.js");
const store = require("../lib/api/_billing-store.js");
const { default: webhook } = await import("../api/billing-webhook.mjs");

async function call(route, { origin = web, body, method = "POST", authenticated = true } = {}) {
  const headers = { host: "sonicsearch.app", origin };
  if (authenticated) Object.assign(headers, { authorization: "Bearer fixture", "x-sonic-auth-token": "fixture" });
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(data) { this.payload = data ? JSON.parse(data) : {}; }
  };
  await billing({ method, query: { route }, body, headers }, res);
  assert.match(res.headers["Cache-Control"], /no-store/);
  assert.ok(!JSON.stringify(res.payload).includes(trace));
  return res;
}

for (const origin of [web, ios, android]) {
  const preflight = await call("checkout", { origin, method: "OPTIONS", authenticated: false });
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["Access-Control-Allow-Origin"], origin);
  assert.match(preflight.headers["Access-Control-Allow-Headers"], /X-Sonic-Auth-Token/i);
  const plans = await call("plans", { origin, method: "GET", authenticated: false });
  assert.deepEqual(plans.payload.plans.map(p => p.cadence), ["monthly", "yearly"]);
}
assert.equal((await call("portal", { authenticated: false })).statusCode, 401);
assert.equal((await call("portal", { origin: "https://other.invalid" })).statusCode, 403);
for (const body of ["null", "{", [], { cadence: "other" }, 42]) {
  assert.equal((await call("checkout", { body })).payload.error, "invalid_body");
}
assert.equal(requests.length, 0);

assert.equal(store.originUrl("http://localhost:8080"), web);
assert.equal(store.originUrl("https://www.sonicsearch.app/path"), "https://www.sonicsearch.app");
assert.equal((await call("checkout", { body: '{"cadence":"yearly"}' })).statusCode, 200);
assert.equal(checkout.line_items[0].price, "yearly");
assert.equal((await call("checkout", { origin: android, body: { cadence: "monthly" } })).statusCode, 200);
assert.equal(checkout.line_items[0].price, "monthly");
assert.equal(checkout.success_url, web + "/?billing=success&tab=profile");
paymentError = true;
const failure = await call("checkout", { body: {} });
assert.equal(failure.statusCode, 502);
assert.deepEqual(failure.payload, { ok: false, error: "billing_failed" });
process.env.SONIC_BILLING_ENABLED = "false";
assert.equal((await call("checkout", { body: {} })).payload.error, "billing_disabled");
assert.equal((await call("portal", { origin: android })).statusCode, 200);
assert.equal(portal.return_url, web + "/?tab=profile");
const apple = signedTransaction => call("apple-transaction", { origin: ios, body: { signedTransaction } });
assert.equal((await apple(["test"])).payload.error, "invalid_apple_signed_data");
assert.equal((await apple("other")).payload.error, "apple_account_mismatch");
assert.equal(membership, undefined);
assert.equal((await apple("test")).payload.active, true);
assert.equal(membership.user_id, userId);

async function notify(provider, body, headers, status) {
  const req = new Request(web + "/api/billing-webhook?provider=" + provider, { method: "POST", headers, body });
  const response = await webhook.fetch(req);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.status, status);
  const payload = await response.json();
  assert.ok(!JSON.stringify(payload).includes(trace));
  return payload;
}
const signature = { "stripe-signature": "test" };
const count = requests.length;
assert.equal((await notify("stripe", "{}", {}, 400)).error, "missing_signature");
assert.equal((await notify("stripe", "{}", { ...signature, "content-length": "600001" }, 400)).error, "invalid_body");
assert.equal((await notify("stripe", "é".repeat(300001), signature, 400)).error, "invalid_body");
assert.equal(stripeBody, undefined);
assert.equal((await notify("stripe", "{}", { "stripe-signature": "invalid" }, 400)).error, "stripe_signature_invalid");
assert.equal((await notify("apple", '{"signedPayload":"invalid"}', {}, 400)).error, "apple_signature_invalid");
assert.equal(requests.length, count);
const original = ' { "message": "Olá" }\n';
assert.equal((await notify("stripe", original, signature, 200)).duplicate, false);
assert.equal(stripeBody, original);
assert.equal(eventUpdate.processed, true);
claim = false;
assert.equal((await notify("stripe", original, signature, 200)).duplicate, true);
claim = null;
assert.equal((await notify("stripe", original, signature, 500)).error, "billing_event_claim_failed");
claim = true;
eventType = "checkout.session.completed";
assert.equal((await notify("stripe", original, signature, 500)).error, "webhook_failed");
assert.equal(eventUpdate.processing_error, "webhook_failed");
assert.equal((await notify("apple", '{"signedPayload":"test"}', {}, 200)).eventId, "notification");
for (const { url, options } of requests) {
  assert.equal(url.hostname, "db.invalid");
  assert.equal(options.redirect, "error");
  assert.ok(options.signal instanceof AbortSignal);
}
console.log("Billing security: ok (web, Android, iOS, Stripe, Apple, simulated only)");
