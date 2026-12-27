import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Only the actual local site and callback may navigate. All Spotify responses
// are fixtures. No account, live API, recording or persistent browser profile.
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.argv[2] || "webkit";
const mobile = engine === "webkit";
const client = "abc12345".repeat(4);
process.env.SONIC_SPOTIFY_PLAYLIST_CLIENT_ID = client;
process.env.SONIC_SPOTIFY_ENABLED = "true";
process.env.SONIC_SPOTIFY_PLAYLIST_ENABLED = "true";
const server = await startTestPreviewServer();
let browser;
try {
  browser = await pw[engine].launch({ args: mobile ? [] : ["--mute-audio"] });
  const context = await browser.newContext({
    viewport: mobile ? { width: 393, height: 852 } : { width: 1440, height: 940 },
    hasTouch: mobile, isMobile: mobile, locale: "pt-BR", serviceWorkers: "block"
  });
  const first = "1".repeat(22), second = "2".repeat(22), token = "test-only-ephemeral-access";
  let enabled = true, challenge = "", exchanges = 0, created = 0, searches = 0;
  const writes = [], errors = [];
  const headers = {
    "Access-Control-Allow-Origin": server.baseUrl,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  };
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const send = json => route.fulfill({ json, headers });
    if (url.origin === server.baseUrl) {
      if (path === "/api/social-config" && url.searchParams.get("feature") === "spotify-playlist")
        return enabled ? route.continue() : send({ enabled: false });
      if (path.startsWith("/api/")) return send({ enabled: false, items: [], tracks: [], ok: true });
      return route.continue();
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.origin === "https://accounts.spotify.com" && path === "/authorize")
      return route.fulfill({ contentType: "text/html", body: "<p>Offline authorization</p>" });
    if (url.origin === "https://accounts.spotify.com" && path === "/api/token") {
      exchanges++;
      const params = new URLSearchParams(request.postData());
      assert.equal(params.get("code"), "fixture");
      assert.equal(params.get("client_id"), client);
      assert.equal(params.get("redirect_uri"), server.baseUrl + "/spotify-callback.html");
      assert.equal(params.has("client_secret"), false);
      assert.equal(createHash("sha256").update(params.get("code_verifier")).digest("base64url"), challenge);
      return send({ scope: "playlist-modify-private", access_token: token, expires_in: 3600 });
    }
    if (url.origin !== "https://api.spotify.com" || request.headers().authorization !== "Bearer " + token)
      return route.abort();
    if (path === "/v1/search") {
      searches++;
      const title = url.searchParams.get("q");
      assert(!title.includes("Descartada"));
      return send({ tracks: { items: title.includes("Amanhecer")
        ? [{ id: second, name: "Amanhecer", artists: [{ name: "Azul" }] }] : [] } });
    }
    assert.equal(request.method(), "POST");
    writes.push([path, request.postDataJSON()]);
    if (path === "/v1/me/playlists") return send({ id: String(++created).padStart(22, "a"), public: false });
    if (path.endsWith("/items")) return send({ snapshot_id: "ok" });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const capture = async label => {
    if (process.env.SONIC_SPOTIFY_SHOTS) await page.screenshot({
      path: process.env.SONIC_SPOTIFY_SHOTS + "/" + engine + "-" + label + ".png", scale: "css"
    });
  };
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof renderLikedTrackHistory === "function");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator("#appTabBar [data-app-tab-target=library]").click();
  const trigger = page.locator("#spotifyExportBtn"), dialog = page.locator("#spotifyExport");
  await trigger.waitFor({ state: "attached" });
  assert.equal(await trigger.isVisible(), false);
  await page.evaluate(first => {
    const entry = (song, artist, id) => likedTrackHistoryEntry({ song, artist, style: "techno",
      spotifyUrl: id ? "https://open.spotify.com/track/" + id : "" });
    likedTrackHistory = [entry("Movimento", "Sol", first), entry("Amanhecer", "Azul"),
      entry("Sem resultado", "Brisa"), entry("Duplicada", "Sol", first)];
    dislikedTrackHistory = [entry("Descartada", "Lua")];
    renderLikedTrackHistory();
    renderDislikedTrackHistory();
  }, first);
  await trigger.waitFor();
  await page.locator('[data-library-view="disliked"]').click();
  assert.equal(await trigger.isVisible(), false);
  await page.locator('[data-library-view="liked"]').click();
  await trigger.waitFor();
  assert(await trigger.evaluate(el => el.getBoundingClientRect().bottom < window.innerHeight - 72));
  await capture("library");
  await page.locator("#librarySearch").fill("Movimento");
  const status = dialog.locator('[role="status"]');
  const close = () => dialog.locator("footer button").first().click();
  const run = async deny => {
    await trigger.click();
    const link = dialog.locator("a");
    await link.waitFor();
    await capture("connect");
    assert.match(await status.textContent(), /Curtidas · 4/);
    const auth = new URL(await link.getAttribute("href")), values = auth.searchParams;
    assert.equal(auth.origin, "https://accounts.spotify.com");
    assert.equal(values.get("scope"), "playlist-modify-private");
    assert.equal(values.get("code_challenge_method"), "S256");
    assert.equal(values.get("client_id"), client);
    const state = values.get("state");
    assert.match(state, /^[\w-]{43}$/);
    assert.notEqual(values.get("code_challenge"), challenge);
    challenge = values.get("code_challenge");
    const popup = context.waitForEvent("page", { timeout: 6000 });
    await link.click();
    const callback = await popup;
    await callback.waitForLoadState("domcontentloaded");
    const before = exchanges;
    await page.evaluate(state => {
      const mail = new BroadcastChannel("sonic-spotify-" + state);
      mail.postMessage({ state: "wrong", code: "forged" }); mail.close();
    }, state);
    await page.waitForTimeout(60);
    assert.equal(exchanges, before);
    const response = deny ? "error=access_denied" : "code=fixture";
    await callback.goto(values.get("redirect_uri") + "?state=" + state + "&" + response, { waitUntil: "commit" });
    if (deny) {
      await dialog.getByText(/Autorização cancelada/).waitFor();
      assert.equal(exchanges, before);
      await close();
      return;
    }
    const confirm = dialog.getByRole("button", { name: "Criar playlist privada" });
    await confirm.waitFor();
    assert.equal(exchanges, before + 1);
    assert.equal(created, before);
    assert(await dialog.getByText("Faixas confirmadas · 2", { exact: true }).isVisible());
    await dialog.locator("summary").first().click();
    assert(await dialog.getByText("Azul — Amanhecer").isVisible());
    await dialog.locator("summary").last().click();
    assert(await dialog.getByText(/Brisa — Sem resultado/).isVisible());
    assert(await dialog.getByText(/Repetidas ignoradas · 1/).isVisible());
    await capture("review");
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await confirm.evaluate(el => { el.click(); el.click(); });
    await dialog.getByText(/Playlist privada criada/).waitFor();
    const id = String(created).padStart(22, "a");
    assert.equal(await dialog.locator("a").getAttribute("href"), "https://open.spotify.com/playlist/" + id);
    assert.deepEqual(writes.slice(-2), [
      ["/v1/me/playlists", { name: "Músicas curtidas no Sonic Search", public: false }],
      ["/v1/playlists/" + id + "/items", { uris: ["spotify:track:" + first, "spotify:track:" + second] }]
    ]);
    await close();
  };
  await run(true);
  await run(false);
  await run(false);
  assert.equal(created, 2);
  assert.equal(searches, 4);
  assert.equal(writes.length, 4);
  assert(await page.evaluate(t => !JSON.stringify([sessionStorage, localStorage]).includes(t), token));
  await trigger.click();
  await dialog.locator("a").waitFor();
  await page.evaluate(() => { recommendationSessionGeneration++; window.dispatchEvent(new Event("sonic:profile-changed")); });
  await dialog.waitFor({ state: "detached" });
  enabled = false;
  await trigger.click();
  await dialog.getByText(/ainda não está configurada/).waitFor();
  assert.equal(await dialog.locator("a").count(), 0);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("PASS", engine, "offline, PKCE callback, full likes, denied permission, filters, matches, no duplicates, two private exports, account switch, missing config");
} finally {
  await browser?.close();
  await server.stop();
}
