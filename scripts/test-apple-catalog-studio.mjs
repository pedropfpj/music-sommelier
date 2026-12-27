import assert from "node:assert/strict";

function song(n) {
  const id = String(1000 + n);
  return {
    id, song: "Teste " + n, artist: "Projeto " + n, genre: "Eletrônica", artistIds: [String(5000 + n)],
    preview: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview123/test/" + id + ".m4a",
    cover: "https://is1-ssl.mzstatic.com/image/thumb/Music/" + id + "/600x600bb.jpg",
    link: "https://music.apple.com/br/album/test/999?i=" + id
  };
}

export async function stubCatalog(context) {
  await context.route("**/api/apple-music-search", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
    const { term, offset, id } = route.request().postDataJSON();
    if (id) return route.fulfill({ json: { tracks: [song(Number(id) - 1000)] } });
    if (term === "vazia") return route.fulfill({ json: { tracks: [], next: null } });
    if (term === "lenta") return new Promise(resolve => setTimeout(resolve, 450))
      .then(() => route.fulfill({ json: { tracks: [song(10)], next: null } }));
    if (term === "falha") return route.fulfill({ status: 502, json: { error: "catalog_unavailable" } });
    const tracks = offset
      ? [song(1), { ...song(8), artistIds: ["5002","5008"] }, song(4), song(5), song(6), song(7)]
      : [song(1), { ...song(9), artist: song(1).artist }, song(2), song(3)];
    return route.fulfill({ json: { tracks, next: offset ? null : 25 } });
  });
}

export async function checkCatalog(page, errors) {
  const search = page.locator("#appleCatalogTerm");
  const start = page.locator("#appleCatalogPlay");
  try {
    await search.fill("lenta");
    await search.press("Enter");
    await page.locator("#appleCatalogExit").click();
    await search.fill("vazia");
    await search.press("Enter");
    await page.waitForFunction(() => document.querySelector("#appleCatalogStatus").textContent.includes("Nenhuma"));
    await page.waitForTimeout(550);
    assert.equal(await start.isVisible(), false, "a canceled response must not resurrect the queue");
    await search.fill("falha");
    await search.press("Enter");
    await page.waitForFunction(() => document.querySelector("#appleCatalogStatus").textContent.includes("indisponível"));
    assert.equal(await start.isVisible(), false);
    await search.fill("teste");
    await search.press("Enter");
    await start.waitFor({ state: "visible" });
    const box = await start.boundingBox();
    assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width + 1);
    await start.click();
    const actions = ["start", "Like", "Pass", "Surprise", "drag", "Like", "Pass"];
    for (const [i, action] of actions.entries()) {
      if (action === "drag") {
        const box = await page.locator("#topSwipeImage").boundingBox();
        const x = box.x + box.width * .62, y = box.y + box.height * .45;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 135, y + 3, { steps: 12 });
        await page.mouse.up();
      } else if (i) await page.locator("#topSwipe" + action + "Btn").click();
      const row = song(i + 1);
      await page.waitForFunction(r => {
        const img = document.querySelector("#topSwipeImage");
        return currentRecommendation?.recordingId === "apple_music:" + r.id &&
          !discoveryActionBusy() && !trackPreview.paused && trackPreview.currentTime > .6 &&
          trackPreviewElementMatchesTrack(currentRecommendation) && img?.naturalWidth &&
          img.src.includes("/" + r.id + "/");
      }, row, { timeout: 5500 });
      assert.equal(await page.locator("#appleMusicLink").getAttribute("href"), row.link);
      assert.equal(await page.locator("#topSwipeMeta").textContent(), row.artist);
      console.log("ok", action, row.id);
    }
    assert.equal(await page.evaluate(() => likedTrackHistory.some(t => t.recordingId === "apple_music:1001")), true);
    await page.locator("#topSwipeSurpriseBtn").click();
    await page.waitForFunction(() => !appleCatalogQueue && currentRecommendation && !appleCatalogDetails.has(currentRecommendation) && !trackPreview.paused);
    assert.equal(await page.evaluate(async () => {
      const entry = likedTrackHistory.find(t => t.recordingId === "apple_music:1001");
      const track = await resolveCatalogReplayTrack(entry);
      return track && prepareCatalogReplayTrack(track, entry.recordingId).recordingId;
    }), "apple_music:1001");
    await search.fill("teste");
    await search.press("Enter");
    await page.waitForFunction(() => document.querySelector("#appleCatalogStatus").textContent.includes("Nenhuma"));
    assert.equal(await start.isVisible(), false, "must not reuse previous artists");
    assert.deepEqual(errors, []);
  } catch (error) {
    console.log(errors, await page.evaluate(() => [document.querySelector("#appleCatalogStatus")?.textContent,
      currentRecommendation?.recordingId, trackPreview?.currentTime, document.querySelector("#topSwipeImage")?.src,
      appleCatalogQueue?.tracks.map(t => t.song), document.querySelector("#appleCatalogSearch")?.outerHTML.slice(0,140)]));
    throw error;
  }
}
