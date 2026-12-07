import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const projectRef = 'uauhiqrflfjhestbupjv';
const cloudOrigin = `https://${projectRef}.supabase.co`;
const bucket = 'sonic-social-comments';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const root = path.resolve(import.meta.dirname, '..');

function deploymentOrigin(value) {
  const url = new URL(value || 'about:blank');
  assert.ok(url.protocol === 'https:' && /^music-sommelier1-[a-z0-9]{9}-cbklabs\.vercel\.app$/.test(url.hostname) &&
    !url.username && !url.password && !url.port && url.pathname === '/' && !url.search && !url.hash,
  'A unique protected Vercel deployment URL is required.');
  return url.origin;
}

function validateStageConfig(env) {
  assert.ok(env.STAGING_PROJECT_REF === projectRef && env.STAGING_SUPABASE_URL === cloudOrigin &&
    env.STAGING_SUPABASE_ANON_KEY && env.STAGING_SUPABASE_SERVICE_ROLE_KEY, 'The configuration is not for the known staging project.');
}

function validateHostedConfig(config, expectedAnonKey) {
  assert.ok(config?.ok && config.enabled && config.features?.friends && config.features?.friendMessages &&
    config.supabaseUrl === cloudOrigin && config.supabaseAuthUrl === cloudOrigin &&
    config.supabaseAnonKey === expectedAnonKey, 'The hosted build is not bound to the expected staging Auth and Friends configuration.');
}

function reportMatches(report, target) {
  return report?.targetType === 'friend_message' && report.reporterUserId === target.reporterUserId &&
    report.targetAuthorId === target.targetAuthorId && report.targetId === target.targetId &&
    report.parentKey === target.parentKey && report.excerpt === target.excerpt;
}

function selfTest() {
  const origin = 'https://music-sommelier1-abc123def-cbklabs.vercel.app';
  assert.equal(deploymentOrigin(origin + '/'), origin);
  for (const rejected of [
    'https://sonicsearch.app', 'https://music-sommelier1-cbklabs.vercel.app',
    origin.replace('https://', 'http://'), origin.replace('https://', 'https://user:secret@'), origin + '/api/friends',
    origin + '?x=1', origin + '.example.test'
  ]) assert.throws(() => deploymentOrigin(rejected));
  assert.throws(() => validateStageConfig({ STAGING_PROJECT_REF: projectRef, STAGING_SUPABASE_URL: 'https://example.test' }));
  const config = { ok: true, enabled: true, features: { friends: true, friendMessages: true },
    supabaseUrl: cloudOrigin, supabaseAuthUrl: cloudOrigin, supabaseAnonKey: 'synthetic-key' };
  validateHostedConfig(config, 'synthetic-key');
  assert.throws(() => validateHostedConfig({ ...config, supabaseAuthUrl: 'https://example.test' }, 'synthetic-key'));
  assert.throws(() => validateHostedConfig(config, 'different-key'));
  const target = { reporterUserId: 'reporter', targetAuthorId: 'author', targetId: 'message', parentKey: 'pair', excerpt: 'fixture' };
  const report = { targetType: 'friend_message', ...target };
  assert.equal(reportMatches(report, target), true);
  assert.equal(reportMatches({ ...report, targetId: 'other' }, target), false);
  assert.equal(reportMatches({ ...report, excerpt: 'other' }, target), false);
  console.log('Staging guard and synthetic cleanup matching passed without network requests.');
}

async function privateEnv(filepath) {
  const info = await lstat(filepath);
  assert.ok(info.isFile() && (info.mode & 0o077) === 0, 'Staging secrets must be in a regular file private to its owner.');
  return parseEnv(await readFile(filepath, 'utf8'));
}

async function json(response) {
  return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
}

function expectStatus(response, expected, step) {
  assert.ok([expected].flat().includes(response.status), `${step} (HTTP ${response.status})`);
}

const blockedObject = id => `moderation/v1/blocks/${createHash('sha256').update(id).digest('hex').slice(0, 48)}.json`;

async function rehearse() {
  assert.ok(process.argv.includes('--staging'), 'Pass --staging to run the disposable-account rehearsal.');
  const origin = deploymentOrigin(process.env.SONIC_MESSAGES_STAGING_URL);
  const staging = await privateEnv(process.env.SONIC_FRIENDS_STAGING_ENV_PATH || path.join(root, '.env.social-staging.local'));
  validateStageConfig(staging);
  const vercelEnvPath = process.env.SONIC_MESSAGES_STAGING_VERCEL_ENV_PATH;
  const bypass = process.env.SONIC_MESSAGES_STAGING_BYPASS ||
    (vercelEnvPath ? (await privateEnv(vercelEnvPath)).VERCEL_AUTOMATION_BYPASS_SECRET : '');
  assert.ok(bypass && /^[^\s]+$/.test(bypass), 'The protected preview automation secret is required.');
  const reportPath = process.env.SONIC_MESSAGES_STAGING_REPORT || path.join(root, '.vercel/friend-messages-staging/result.json');
  const bundle = await readFile(path.join(root, 'app.min.js'));
  const bundleHash = createHash('sha256').update(bundle).digest('hex');
  const buildSource = await readFile(path.join(root, 'app.js'), 'utf8');
  const buildId = buildSource.match(/\bSONIC_APP_BUILD_ID\s*=\s*["']([a-z\d]+)["']/i)?.[1];
  assert.ok(buildId, 'Cannot identify the candidate application build.');
  const report = { passed: false, buildId, checks: [], fixtureUsersCreated: 0,
    fixtureUsersDeleted: 0, fixtureStorageObjectsDeleted: 0, cleanupComplete: false };

  const accounts = new Map();
  const createdEmailAttempts = new Set();
  const reportPrefixes = new Map();
  const exactReportPaths = new Set();
  let moderationTarget;
  let failure;

  async function cloud(route, { method = 'GET', body, token, admin = false } = {}) {
    assert.ok(/^\/(auth|rest|storage)\/v1\//.test(route));
    const apiKey = admin ? staging.STAGING_SUPABASE_SERVICE_ROLE_KEY : staging.STAGING_SUPABASE_ANON_KEY;
    return json(await fetch(cloudOrigin + route, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { apikey: apiKey, Authorization: `Bearer ${token || apiKey}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }));
  }

  async function hosted(route, { method = 'GET', body, token } = {}) {
    const url = new URL(route, origin);
    assert.equal(url.origin, origin);
    return fetch(url, {
      method, redirect: 'error', signal: AbortSignal.timeout(18000),
      headers: { 'x-vercel-protection-bypass': bypass, Origin: origin, Referer: origin + '/',
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  }

  async function action(actor, actionName, body, params = {}, route = '/api/friends') {
    const target = route + '?' + new URLSearchParams({ action: actionName, ...params });
    return json(await hosted(target, { method: body ? 'POST' : 'GET', body: body ? { action: actionName, ...body } : undefined,
      token: actor?.access_token }));
  }

  async function friendOk(actor, name, body, params, route) {
    const response = await action(actor, name, body, params, route);
    expectStatus(response, 200, name);
    assert.ok(response.body?.ok, `${name} did not return a successful response.`);
    return response.body;
  }

  async function createAccount(index) {
    const email = `sonic-messages-disposable-${randomUUID()}@example.test`;
    const password = randomBytes(32).toString('base64url');
    const displayName = `Sonic staging QA ${index}`;
    createdEmailAttempts.add(email);
    const created = await cloud('/auth/v1/admin/users', { method: 'POST', admin: true,
      body: { email, password, email_confirm: true } });
    expectStatus(created, [200, 201], 'Staging Auth account creation');
    assert.ok(uuid.test(created.body?.id), 'Staging Auth returned an invalid user identifier.');
    accounts.set(email, created.body.id);
    const signed = await cloud('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
    expectStatus(signed, 200, 'Staging password sign-in');
    assert.ok(signed.body?.user?.id === created.body.id && signed.body?.access_token, 'The signed staging session has the wrong user.');
    return { ...signed.body, id: created.body.id, displayName };
  }

  async function connect(sender, peer, accept = true) {
    const invite = (await friendOk(peer, 'create-invite', { clientRequestId: randomUUID() })).invite;
    const pending = await friendOk(sender, 'request', { userId: peer.id, inviteToken: invite.token, clientRequestId: randomUUID() });
    assert.ok(pending.relationship === 'outgoing' && uuid.test(pending.relationshipId), 'Friend request is not pending.');
    if (accept) {
      const accepted = await friendOk(peer, 'respond', { userId: sender.id, relationshipId: pending.relationshipId, decision: 'accept' });
      assert.equal(accepted.relationship, 'accepted');
    }
    return pending.relationshipId;
  }

  async function listReports(prefix) {
    const names = [];
    const limit = 100;
    for (let offset = 0; offset <= 1000; offset += limit) {
      const listing = await cloud(`/storage/v1/object/list/${bucket}`, { method: 'POST', admin: true,
        body: { prefix, offset, limit, sortBy: { column: 'name', order: 'asc' } } });
      expectStatus(listing, 200, 'Private moderation object listing');
      assert.ok(Array.isArray(listing.body), 'Invalid private moderation listing.');
      for (const object of listing.body) {
        if (object.name?.endsWith('.json') && uuid.test(object.name.slice(0, -5))) names.push(`${prefix}/${object.name}`);
      }
      if (listing.body.length < limit) return names;
    }
    throw new Error('The disposable moderation listing exceeded its safe scan limit.');
  }

  async function findSyntheticReports() {
    if (!moderationTarget) return;
    // The Vercel invocation may have finished after its caller timed out.
    for (let attempt = 0; attempt < 3; attempt++) {
      for (const [prefix, previous] of reportPrefixes) {
        for (const name of await listReports(prefix)) {
          if (previous.has(name) || exactReportPaths.has(name)) continue;
          const item = await cloud(`/storage/v1/object/${bucket}/${name}`, { admin: true });
          if (item.status === 200 && reportMatches(item.body, moderationTarget)) exactReportPaths.add(name);
        }
      }
      if (exactReportPaths.size || attempt === 2) return;
      await delay(1000);
    }
  }

  try {
    const anonymous = await fetch(origin + '/index.html', { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    assert.ok([301, 302, 303, 307, 308, 401, 403].includes(anonymous.status), 'Vercel deployment protection did not block anonymous access.');
    await anonymous.body?.cancel();
    const html = await hosted('/index.html');
    assert.ok(html.ok && (await html.text()).includes(`app.min.js?v=${buildId}`), 'Protected deployment is not serving the candidate HTML.');
    const deployed = await hosted(`/app.min.js?v=${buildId}`);
    assert.ok(deployed.ok && createHash('sha256').update(Buffer.from(await deployed.arrayBuffer())).digest('hex') === bundleHash,
      'Protected deployment is not serving the exact candidate bundle.');
    const config = await json(await hosted('/api/social-config'));
    expectStatus(config, 200, 'Staging social config');
    validateHostedConfig(config.body, staging.STAGING_SUPABASE_ANON_KEY);
    const table = await cloud('/rest/v1/friend_messages?select=id&limit=0', { admin: true });
    expectStatus(table, 200, 'Staging service-role migration check');
    const unauthenticated = await action(null, 'overview');
    expectStatus(unauthenticated, 401, 'Unauthenticated Friends request');
    assert.ok(unauthenticated.headers.get('cache-control')?.includes('no-store'), 'Private Friends response must not be cacheable.');
    report.checks.push('protected preview, exact candidate bundle, staging-only backend binding, migration and signed-session requirement');

    const a = await createAccount(1), b = await createAccount(2), c = await createAccount(3);
    for (const account of [a, b, c]) await friendOk(account, 'settings', { displayName: account.displayName, username: '' });
    const directTable = await cloud('/rest/v1/friend_messages?select=id&limit=0', { token: c.access_token });
    expectStatus(directTable, [401, 403, 404], 'Client cannot use the private PostgREST table');
    const relationshipId = await connect(a, b, false);
    const forgedRpc = await cloud('/rest/v1/rpc/sonic_friend_messages', { method: 'POST', token: c.access_token,
      body: { p_actor_id: a.id, p_action: 'conversation', p_relationship_id: relationshipId, p_payload: {} } });
    expectStatus(forgedRpc, [401, 403, 404], 'Client cannot invoke the service-only messages RPC');
    const trackData = JSON.parse(await readFile(path.join(root, 'data/new-wave-web-reviewed-recordings.json'), 'utf8')).records[0].row;
    const track = { artist: trackData.artist, title: trackData.song, style: trackData.style,
      catalogId: trackData.recording_id, url: trackData.source_url };
    const text = `Synthetic staging message ${randomUUID()}`;
    const send = { relationshipId, clientRequestId: randomUUID(), text, track };
    expectStatus(await action(a, 'send-message', send), 404, 'Pending friendship cannot send');
    await friendOk(b, 'respond', { userId: a.id, relationshipId, decision: 'accept' });
    const parallel = await Promise.all([friendOk(a, 'send-message', send), friendOk(a, 'send-message', send)]);
    const messageId = parallel[0].message?.id;
    assert.ok(uuid.test(messageId) && parallel[1].message?.id === messageId, 'Concurrent retry created different message IDs.');
    expectStatus(await action(a, 'send-message', { ...send, text: text + ' edited' }), 409, 'Changed replay conflicts');
    for (const [viewer, status] of [[a, 200], [b, 200], [c, 404]]) {
      const direct = await action(viewer, 'message', undefined, { relationshipId, messageId });
      expectStatus(direct, status, 'Exact card capability');
      assert.ok(direct.headers.get('cache-control')?.includes('no-store'), 'Private messages must not be cached.');
      if (status === 200) {
        const { message } = direct.body;
        assert.ok(message?.text === text && message.mine === (viewer === a), 'Message contents or ownership did not match.');
        assert.deepEqual(message.track, track);
      }
    }
    const thread = await friendOk(b, 'conversation', undefined, { relationshipId });
    assert.ok(thread.messages.length === 1 && thread.messages[0].id === messageId, 'The recipient did not see exactly one persisted message.');
    expectStatus(await action(b, 'delete-message', { relationshipId, messageId }), 404, 'Recipient cannot delete sender message');
    report.checks.push('three real Auth identities, PostgREST access controls, pending and outsider denied, exact Apple card and concurrent send idempotency');

    const bucketInfo = await cloud(`/storage/v1/bucket/${bucket}`, { admin: true });
    expectStatus(bucketInfo, 200, 'Existing moderation bucket');
    assert.equal(bucketInfo.body?.public, false, 'Moderation bucket must be private.');
    const now = new Date();
    const dates = [now, new Date(now.getTime() + 60000)].map(day => day.toISOString().slice(0, 10));
    for (const date of new Set(dates)) {
      const prefix = `moderation/v1/reports/${date}`;
      reportPrefixes.set(prefix, new Set(await listReports(prefix)));
    }
    moderationTarget = { reporterUserId: b.id, targetAuthorId: a.id, targetId: messageId, parentKey: relationshipId, excerpt: text };
    await friendOk(b, 'report-message', { relationshipId, messageId });
    await findSyntheticReports();
    assert.equal(exactReportPaths.size, 1, 'Expected exactly one matching synthetic moderation object.');
    const [reportObject] = exactReportPaths;
    expectStatus(await cloud(`/storage/v1/object/public/${bucket}/${reportObject}`), [400, 401, 403, 404], 'Moderation object is not public');

    const deleted = (await friendOk(a, 'delete-message', { relationshipId, messageId })).message;
    assert.ok(deleted?.deleted && !deleted.text && !deleted.track, 'Deletion did not remove the text and track.');
    assert.equal((await friendOk(a, 'send-message', send)).message.deleted, true, 'A retry resurrected a deleted message.');
    expectStatus(await action(b, 'message', undefined, { relationshipId, messageId }), 404, 'Deleted raw message is inaccessible');
    await friendOk(a, 'remove', { userId: b.id, relationshipId });
    expectStatus(await action(b, 'conversation', undefined, { relationshipId }), 404, 'Removed friendship cannot see history');
    const newRelationship = await connect(a, b);
    assert.equal((await friendOk(b, 'conversation', undefined, { relationshipId: newRelationship })).messages.length, 0);
    await friendOk(b, 'block', { userId: a.id, blocked: true }, undefined, '/api/comments');
    expectStatus(await action(a, 'conversation', undefined, { relationshipId: newRelationship }), 404, 'Blocked friendship cannot see history');
    report.checks.push('private moderation Storage, deletion tombstone, replay protection, removal and block revocation');
    report.passed = true;
  } catch (error) {
    failure = error;
  } finally {
    let clean = true;
    // Recover exact fixture UUIDs if account creation committed but its response was lost.
    if (createdEmailAttempts.size > accounts.size) {
      try {
        for (let page = 1; page <= 30; page++) {
          const list = await cloud(`/auth/v1/admin/users?page=${page}&per_page=200`, { admin: true });
          expectStatus(list, 200, 'Fixture account recovery listing');
          assert.ok(Array.isArray(list.body?.users), 'Invalid fixture account recovery response.');
          for (const user of list.body.users) {
            if (createdEmailAttempts.has(user.email) && uuid.test(user.id)) accounts.set(user.email, user.id);
          }
          if (accounts.size === createdEmailAttempts.size || list.body.users.length < 200) break;
          if (page === 30) clean = false;
        }
      } catch (_) { clean = false; }
    }
    report.fixtureUsersCreated = accounts.size;

    try {
      await findSyntheticReports();
      if (moderationTarget && !exactReportPaths.size) clean = false;
      const paths = [...exactReportPaths, ...[...accounts.values()].map(blockedObject)];
      if (paths.length) {
        const removed = await cloud(`/storage/v1/object/${bucket}`, { method: 'DELETE', admin: true, body: { prefixes: paths } });
        expectStatus(removed, [200, 204, 400, 404], 'Exact synthetic Storage cleanup');
        for (const name of paths) {
          const absent = await cloud(`/storage/v1/object/${bucket}/${name}`, { admin: true });
          expectStatus(absent, [400, 404], 'Synthetic Storage object absent');
        }
        report.fixtureStorageObjectsDeleted = Array.isArray(removed.body) ? removed.body.length : exactReportPaths.size;
      }
    } catch (_) { clean = false; }

    for (const id of accounts.values()) {
      try {
        const result = await cloud(`/auth/v1/admin/users/${id}`, { method: 'DELETE', admin: true });
        expectStatus(result, [200, 204, 404], 'Exact synthetic account cleanup');
        const absent = await cloud(`/auth/v1/admin/users/${id}`, { admin: true });
        expectStatus(absent, 404, 'Synthetic Auth account absent');
        report.fixtureUsersDeleted++;
        const messages = await cloud(`/rest/v1/friend_messages?select=id&sender_id=eq.${id}&limit=1`, { admin: true });
        expectStatus(messages, 200, 'Check synthetic messages cascade');
        assert.ok(Array.isArray(messages.body) && messages.body.length === 0, 'Synthetic messages remain after fixture removal.');
      } catch (_) { clean = false; }
    }
    report.cleanupComplete = clean && report.fixtureUsersDeleted === report.fixtureUsersCreated;
    report.passed &&= report.cleanupComplete;
    report.finishedAt = new Date().toISOString();
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
    console.log(JSON.stringify(report));
  }
  if (!report.cleanupComplete) throw new Error('Synthetic staging cleanup was incomplete. Production gate remains closed.');
  if (failure) throw failure;
}

try {
  if (process.argv.includes('--self-test')) selfTest();
  else await rehearse();
} catch (error) {
  // Do not expose response bodies, tokens, Auth emails, storage names, or fetch internals.
  console.error(error instanceof assert.AssertionError ? error.message.split('\n')[0] : 'Staging rehearsal failed before all checks and cleanup could be confirmed.');
  process.exitCode = 1;
}
