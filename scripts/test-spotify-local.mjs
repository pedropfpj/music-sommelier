import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";

// Local-only QA. All Spotify routes are intercepted, including the approval page.
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.argv[2] || "webkit";
const temp = createServer().listen(0, "127.0.0.1");
await new Promise(ok => temp.once("listening", ok));
const { port } = temp.address();
await new Promise(ok => temp.close(ok));
const base = "http://127.0.0.1:" + port;
const env = { ...process.env, SONIC_SPOTIFY_PLAYLIST_CLIENT_ID: "a".repeat(32), SONIC_SPOTIFY_ENABLED: "true", SONIC_SPOTIFY_PLAYLIST_ENABLED: "true" };
const child = spawn(process.execPath, ["scripts/spotify-local-server.mjs", "--port", String(port)], { env, stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then(r => r.ok, () => false)) break;
    await delay(50);
  }
  assert.equal((await fetch(base + "/.env.local")).status, 404);
  assert.equal((await fetch(base, { headers: { Origin: "https://example.org" } })).status, 403);
  assert.equal((await fetch(base, { method: "POST" })).status, 405);
  browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.setDefaultTimeout(7500);
  const id = i => String(i).padStart(22, "b");
  const likedTrackHistory = Array.from({ length: 56 }, (_, i) => ({
    artist: "Artista", song: "Faixa " + i, spotifyUrl: "https://open.spotify.com/track/" + id(i)
  }));
  const file = rows => ({ name: "test.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    app: "sonic-search-profile-backup", session: { username: "local-fixture-only" },
    data: { progress: { likedTrackHistory: rows, dislikedTrackHistory: [{ song: "NeverSend" }] } }
  })) });
  const scope = "playlist-modify-private playlist-read-private";
  const lists = new Map(), reads = [];
  let stale = true;
  await context.route("**/*", async route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin === base) return route.continue();
    assert(!JSON.stringify([u.href, req.postData()]).match(/local-fixture-only|NeverSend/));
    const headers = { "access-control-allow-origin": base, "access-control-allow-headers": "Authorization, Content-Type", "access-control-allow-methods": "GET, POST, OPTIONS" };
    const send = json => route.fulfill({ headers, json });
    if (req.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    if (u.origin === "https://accounts.spotify.com" && u.pathname === "/authorize")
      return route.fulfill({ contentType: "text/html", body: "<p>Test</p>" });
    if (u.origin === "https://accounts.spotify.com" && u.pathname === "/api/token")
      return send({ scope, access_token: "test-only" });
    if (u.origin !== "https://api.spotify.com") return route.abort();
    assert.equal(req.headers().authorization, "Bearer test-only");
    if (req.method() === "POST" && u.pathname === "/v1/me/playlists") {
      const payload = req.postDataJSON();
      assert.deepEqual(payload, { name: "Músicas curtidas no Sonic Search", public: false });
      const key = id(100 + lists.size);
      lists.set(key, []);
      return send({ ...payload, id: key });
    }
    const key = u.pathname.split("/")[3];
    const saved = lists.get(key);
    assert(saved);
    if (req.method() === "POST" && u.pathname.endsWith("/items")) {
      saved.push(...req.postDataJSON().uris.map(x => x.split(":")[2]));
      return send({ snapshot_id: "v1" });
    }
    assert.equal(req.method(), "GET");
    if (u.pathname.endsWith("/items")) {
      const offset = Number(u.searchParams.get("offset"));
      return send({ total: saved.length, offset, items: saved.slice(offset, offset + 50).map(id => ({ item: { id } })) });
    }
    reads.push(key);
    return send({ name: "Músicas curtidas no Sonic Search", public: stale, id: key, owner: { id: "fixture" }, snapshot_id: "v1" });
  });
  await page.goto(base);
  const input = page.locator("#source"), link = page.locator("#connect");
  await input.setInputFiles(file([]));
  await page.getByText(/Esta cópia não contém/).waitFor();
  assert.equal(await link.isVisible(), false);
  await input.setInputFiles(file(likedTrackHistory));
  await link.waitFor();
  const auth = new URL(await link.getAttribute("href")).searchParams;
  assert.equal(auth.get("scope"), scope);
  assert.equal(auth.get("redirect_uri"), base + "/spotify-callback.html");
  const popup = context.waitForEvent("page");
  await link.click();
  const approval = await popup;
  await approval.waitForLoadState("domcontentloaded");
  await approval.goto(auth.get("redirect_uri") + "?code=fixture&state=" + auth.get("state"), { waitUntil: "commit" });
  await page.getByText(/56 para enviar/).waitFor();
  assert.equal(lists.size, 0);
  await page.locator("#create").click();
  await page.getByText(/dados devolvidos não conferem/).waitFor();
  assert(await page.locator("#create").isDisabled());
  stale = false;
  await page.locator("#check").click();
  await page.getByText(/Primeira playlist privada confirmada/).waitFor();
  assert.equal(lists.size, 1);
  await page.locator("#create").click();
  await page.getByText(/Duas playlists privadas distintas/).waitFor();
  assert.equal(lists.size, 2);
  assert.deepEqual(reads, [id(100), id(100), id(100), id(101)]);
  for (const list of lists.values()) assert.deepEqual(list, likedTrackHistory.map((_, i) => id(i)));
  assert.equal(await page.locator("#create").isVisible(), false);
  assert.deepEqual(errors, []);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS", engine, "offline only, local-only file, exactly two distinct writes, flag mismatch, read-only retry, 56 ordered tracks, first preserved");
} finally {
  await browser?.close();
  child.kill("SIGTERM");
}
