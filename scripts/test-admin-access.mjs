#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const envKeys = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SONIC_OWNER_EMAILS",
  "SONIC_ADMIN_EMAILS",
  "SONIC_MODERATOR_EMAILS",
  "SONIC_PAID_USER_EMAILS"
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;

function restoreEnvironment() {
  envKeys.forEach((key) => {
    delete process.env[key];
    if (originalEnv[key] !== undefined) process.env[key] = originalEnv[key];
  });
  global.fetch = originalFetch;
}

function request(token = "", method = "GET") {
  return {
    method,
    body: {},
    headers: token ? { authorization: `Bearer ${token}` } : {}
  };
}

function responseHarness() {
  return {
    statusCode: 0,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    end(value = "") {
      this.body = value ? JSON.parse(value) : null;
    }
  };
}

async function main() {
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_ANON_KEY = "anon-test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";
  process.env.SONIC_OWNER_EMAILS = "owner@example.com";
  process.env.SONIC_ADMIN_EMAILS = " ADMIN@example.com ";
  process.env.SONIC_MODERATOR_EMAILS = "moderator@example.com";
  process.env.SONIC_PAID_USER_EMAILS = "paid@example.com";

  const emails = {
    owner: "owner@example.com",
    admin: "admin@example.com",
    moderator: "moderator@example.com",
    free: "free@example.com",
    paid: "paid@example.com"
  };
  const id = "11111111-1111-4111-8111-111111111111";
  const confirmed = "2026-05-02T14:00:00.000Z";
  const identities = new Map([
    ["metadata", { id, user_metadata: { email: emails.owner, email_verified: true, admin: true } }],
    ["rawmetadata", { id, raw_user_meta_data: { email: emails.admin }, email_confirmed_at: confirmed }],
    ["phone", { id, email: emails.owner, confirmed_at: confirmed, phone_confirmed_at: confirmed }],
    ["pending", { id, email: emails.admin, email_confirmed_at: null }],
    ["badtime", { id, email: emails.moderator, email_confirmed_at: "not-a-date" }],
    ["pendingpaid", { id, email: emails.paid }],
    ["missingid", { email: emails.owner, email_confirmed_at: confirmed }],
    ["badid", { id: "not-a-user", email: emails.admin, email_confirmed_at: confirmed }],
    ["guest", { id, is_anonymous: true, email: emails.admin, email_confirmed_at: confirmed }]
  ]);
  let analyticsReads = 0;
  let analyticsFailure = false;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/auth/v1/user")) {
      const token = String(options.headers?.Authorization || "").replace(/^Bearer\s+/i, "");
      if (identities.has(token)) return { ok: true, json: async () => identities.get(token) };
      const email = emails[token];
      return email
        ? { ok: true, json: async () => ({ id, email, email_confirmed_at: confirmed }) }
        : { ok: false, json: async () => ({ message: "invalid" }) };
    }
    if (String(url).includes("/rest/v1/beta_events")) {
      analyticsReads++;
      if (analyticsFailure) return { ok: false, json: async () => ({ message: "internal database details" }) };
      return { ok: true, statusText: "OK", json: async () => [] };
    }
    if (String(url).includes("/rest/v1/sonic_memberships")) {
      return { ok: true, statusText: "OK", json: async () => [] };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const { resolveAccessContext } = require("../lib/api/_access-control");
  const accessHandler = require("../lib/api/_access-context");
  const analyticsHandler = require("../lib/api/_admin-analytics");
  const analyticsPrivate = analyticsHandler._private;

  const owner = await resolveAccessContext(request("owner"));
  const admin = await resolveAccessContext(request("admin"));
  const moderator = await resolveAccessContext(request("moderator"));
  const free = await resolveAccessContext(request("free"));
  const paid = await resolveAccessContext(request("paid"), {}, { includeMembership: true });
  assert.equal(owner.role, "owner");
  assert.equal(owner.canAccessAdmin, true);
  assert.equal(admin.role, "admin");
  assert.equal(admin.canAccessAdmin, true);
  assert.equal(admin.canModerate, true);
  assert.equal(moderator.role, "moderator");
  assert.equal(moderator.canAccessAdmin, false);
  assert.equal(moderator.canModerate, true);
  assert.equal(free.role, "free");
  assert.equal(free.canAccessAdmin, false);
  assert.equal(paid.role, "premium");
  assert.equal(paid.premium, true);
  assert.equal(paid.membership.provider, "manual");

  for (const [name, identity] of identities) {
    const validSession = identity.id === id && !identity.is_anonymous;
    const context = await resolveAccessContext(request(name), {}, { includeMembership: true });
    assert.equal(context.authenticated, validSession, name);
    assert.equal(context.role, validSession ? "free" : "anonymous", name);
    assert.equal(context.email, "", name);
    assert.equal(context.canAccessAdmin || context.canModerate || context.owner || context.premium, false, name);
    const denied = responseHarness();
    await analyticsHandler(request(name), denied);
    assert.equal(denied.statusCode, validSession ? 403 : 401, name);
  }
  assert.equal(analyticsReads, 0, "Unauthorized requests never query private events");
  const dualHeaders = request("admin");
  dualHeaders.headers["x-sonic-auth-token"] = "admin";
  assert.equal((await resolveAccessContext(dualHeaders)).canAccessAdmin, true);
  dualHeaders.headers["x-sonic-auth-token"] = "free";
  assert.equal((await resolveAccessContext(dualHeaders)).authenticated, false);
  assert.equal((await resolveAccessContext(request(), { authAccessToken: ["admin"] })).authenticated, false);

  const accessResponse = responseHarness();
  await accessHandler(request("admin"), accessResponse);
  assert.equal(accessResponse.statusCode, 200);
  assert.equal(accessResponse.body.viewer.canAccessAdmin, true);
  assert.equal(accessResponse.body.viewer.membership.plan.code, "free");

  const paidAccessResponse = responseHarness();
  await accessHandler(request("paid"), paidAccessResponse);
  assert.equal(paidAccessResponse.statusCode, 200);
  assert.equal(paidAccessResponse.body.viewer.premium, true);

  const deniedResponse = responseHarness();
  await analyticsHandler(request("moderator"), deniedResponse);
  assert.equal(deniedResponse.statusCode, 403);
  assert.equal(deniedResponse.body.error, "admin_required");

  const analyticsResponse = responseHarness();
  await analyticsHandler(request("admin"), analyticsResponse);
  assert.equal(analyticsResponse.statusCode, 200);
  assert.equal(analyticsResponse.body.ok, true);
  assert.match(analyticsResponse.headers["Cache-Control"], /no-store/);
  analyticsFailure = true;
  const failure = responseHarness();
  await analyticsHandler(request("owner"), failure);
  assert.equal(failure.statusCode, 502);
  assert.deepEqual(failure.body, { ok: false, error: "analytics_query_failed" });

  const now = Date.parse("2026-07-21T12:00:00.000Z");
  const sessionRows = [
    { event_name: "app_session_started", anonymous_id: "person-a", session_id: "session-a1", occurred_at: "2026-07-21T00:00:00.000Z", platform: "ios", environment: "production" },
    { event_name: "app_session_started", anonymous_id: "person-a", session_id: "session-a2", occurred_at: "2026-07-21T08:00:00.000Z", platform: "ios", environment: "production" },
    { event_name: "app_session_started", anonymous_id: "person-b", session_id: "session-b1", occurred_at: "2026-07-21T09:00:00.000Z", platform: "web", environment: "production" },
    { event_name: "app_session_started", anonymous_id: "preview-person", session_id: "preview-session", occurred_at: "2026-07-21T10:00:00.000Z", platform: "web", environment: "preview" }
  ];
  const activityRows = [
    { event_name: "recommendation_generated", anonymous_id: "person-a", session_id: "session-a2", occurred_at: "2026-07-21T08:10:00.000Z", environment: "production" },
    { event_name: "recommendation_generated", anonymous_id: "person-b", session_id: "session-b1", occurred_at: "2026-07-21T09:10:00.000Z", environment: "production" },
    { event_name: "preview_played", anonymous_id: "person-a", session_id: "session-a2", occurred_at: "2026-07-21T08:12:00.000Z", environment: "production" },
    { event_name: "track_disliked", anonymous_id: "person-a", session_id: "session-a2", occurred_at: "2026-07-21T08:13:00.000Z", environment: "production", payload: { reason: "preview_issue", artist: "Artist A", song: "Track A", style: "Techno" } },
    { event_name: "share_card_clicked", anonymous_id: "person-b", session_id: "session-b1", occurred_at: "2026-07-21T09:15:00.000Z", environment: "production" }
  ];
  const measured = analyticsPrivate.aggregateAnalytics(sessionRows, activityRows, { now });
  assert.deepEqual(measured.periods.day, { days: 1, users: 2, sessions: 3 });
  assert.deepEqual(measured.platforms, { days: 30, android: 0, ios: 1, web: 1 });
  assert.equal(measured.retention.returningUsers, 1);
  assert.equal(measured.retention.rate, 50);
  assert.equal(measured.funnel.stages.opened.users, 2);
  assert.equal(measured.funnel.stages.listened.rate, 50);
  assert.equal(measured.funnel.stages.valued.rate, 50);
  assert.equal(measured.issues.total, 1);
  assert.equal(measured.issues.byReason.preview_issue, 1);
  assert.equal(measured.measurement.preciseRate, 100);

  // Exact UTC calendar days. Day 7 is still open for C and day 1 for D.
  const consent = { consent_version: "2026-09-22" };
  const visit = (browser, day, first = false) => ({
    event_name: "app_session_started", anonymous_id: browser, session_id: browser + day,
    platform: "web", environment: "production", schema_version: 2,
    occurred_at: "2026-07-" + day + "T10:00:00Z",
    payload: { ...consent, is_first_session: first }
  });
  const visits = [
    visit("A", 11), visit("A", 10, true), visit("A", 17), visit("A", 17),
    visit("B", 12, true), visit("B", 14), visit("C", 14, true), visit("C", 21),
    visit("D", 20, true), visit("D", 21), visit("E", 13),
    { ...visit("F", 11, true), environment: "preview" },
    { ...visit("G", 11, true), payload: { is_first_session: true } },
    { ...visit("H", 11, true), anonymous_id: null },
    { ...visit("I", 11, true), platform: "ios" },
    { ...visit("J", 11, true), occurred_at: "2026-06-11T10:00:00Z" }
  ];
  const preview = (session, trackKey) => ({
    ...session, event_name: "preview_played", schema_version: 1, payload: { ...consent, trackKey }
  });
  const tracks = (session, count) => Array.from({ length: count }, (_, index) => preview(session, "song" + index));
  const previews = [
    ...tracks(visits[0], 10), ...tracks(visits[1], 5), ...tracks(visits[4], 4),
    ...tracks(visits[4], 4), preview(visits[4], " "), preview(visit("absent", 12), "other"),
    { ...preview(visits[4], "extra"), anonymous_id: "E" },
    { ...preview(visits[4], "extra"), payload: { trackKey: "extra" } },
    { ...preview(visits[4], "extra"), occurred_at: "2026-07-11T10:00:00Z" },
    { ...preview(visits[4], "extra"), occurred_at: "2026-07-22T10:00:00Z" }
  ];
  const discovery = analyticsPrivate.aggregateAnalytics(visits, previews, { now }).discovery;
  assert.deepEqual(discovery, {
    day1: { count: 1, total: 3, rate: 33.3 }, day7: { count: 1, total: 2, rate: 50 },
    five: { count: 2, total: 3, rate: 66.7 }, ten: { count: 1, total: 3, rate: 33.3 }
  });
  assert.equal(measured.discovery.day1.rate, null, "Legacy or missing cohorts must not display as 0%");
  assert.equal(analyticsPrivate.aggregateAnalytics([visits[4]], [], { now }).discovery.day1.rate, 0);
  assert.equal(analyticsPrivate.aggregateAnalytics(visits, previews, { now, sessionsTruncated: true }).discovery, null);
  const incomplete = analyticsPrivate.aggregateAnalytics(visits, previews, { now, activityTruncated: true });
  assert.equal(incomplete.partial, true);
  assert.deepEqual(incomplete.discovery, { day1: discovery.day1, day7: discovery.day7 });

  const appSource = fs.readFileSync(path.join(rootDir, "app.js"), "utf8");
  const indexSource = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(rootDir, "vercel.json"), "utf8"));
  assert.match(appSource, /function hasAdminAccess\(\)/);
  assert.match(appSource, /refreshAdminAccess\(\{ force: true \}\)/);
  assert.match(appSource, /function loadAdminOperations\(options = \{\}\)/);
  assert.doesNotMatch(appSource, /data-admin-delete-post/);
  assert.match(indexSource, /data-more-tab-target="admin"/);
  assert.match(appSource, /renderAdminDiscovery\(data\.discovery\)/);
  for (const metric of ["Day1", "Day7", "Five", "Ten"]) {
    assert.ok(indexSource.includes('id="adminDiscovery' + metric + '"'));
    assert.ok(indexSource.includes('id="adminDiscovery' + metric + 'Base"'));
  }
  assert.match(indexSource, /id="adminFunnelList"/);
  assert.match(indexSource, /id="adminHealthGrid"/);
  assert.doesNotMatch(indexSource, /id="adminModerationList"/);
  assert.match(indexSource, /adminAccessEndpoint: "\/api\/access-context"/);
  assert.ok(vercelConfig.rewrites.some((rewrite) => rewrite.source === "/admin/analytics"));
  assert.ok(vercelConfig.rewrites.some((rewrite) => rewrite.source === "/api/access-context"));
  console.log("Admin access and navigation contract: ok");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(restoreEnvironment);
