import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { startTestPreviewServer } = await import(pathToFileURL(process.cwd()+"/scripts/test-preview-server.mjs"));
const engine = process.argv.includes("--webkit") ? "webkit" : "chromium";
if (engine === "webkit" && !process.env.SONIC_PLAYWRIGHT_MODULE) throw new Error("WebKit requires a silent Playwright wrapper");
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const preview = await startTestPreviewServer();
assert.equal(new URL(preview.baseUrl).hostname, "127.0.0.1");
const browser = await pw[engine].launch({ headless:true, ...(engine === "chromium" ? {args:["--mute-audio","--disable-background-networking"]} : {}) });
try {
  const ctx = await browser.newContext({ viewport:{width:1366,height:900}, locale:"pt-BR", serviceWorkers:"block", reducedMotion:"reduce" });
  await ctx.route("**/*", async r => {
    const request=r.request(), url=new URL(request.url());
    if(request.resourceType()==="media" || url.origin!==preview.baseUrl || url.pathname.startsWith("/_vercel/"))return r.abort();
    if(url.pathname.startsWith("/api/"))return r.fulfill({json:{ok:true,enabled:false,items:[],tracks:[]}});
    if(process.env.TEST_VOLUME_OVERRIDE && url.pathname==="/web-visual-refresh.js")return r.fulfill({contentType:"application/javascript",body:await readFile(process.env.TEST_VOLUME_OVERRIDE)});
    return r.continue();
  });
  await ctx.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      return dest === this.context.destination && !(this.context instanceof OfflineAudioContext) ? dest : connect.call(this, dest, ...args);
    };
  });
  const p=await ctx.newPage();
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.addInitScript(()=>localStorage.setItem("sonic_search:privacy:analytics:v1","no"));
  await p.goto(preview.baseUrl+"/?lang=pt&recommendation=0",{waitUntil:"domcontentloaded"});
  const summary=p.locator(".web-volume-menu summary"),range=p.locator("#audioVolumeSlider");
  for(let i=0;i<20;i++){
    if(await summary.isVisible())break;
    for(const s of ["#privacyEssentialBtn","#languageScreen [data-lang=pt]","#authGuestBtn","#usageGuideContinueBtn","#tasteCalibrationSkipBtn","#startBtn"]){
      if(await p.locator(s).isVisible()){await p.locator(s).click();break}
    }
    await p.waitForTimeout(180);
  }
  await summary.waitFor({state:"visible"});
  await p.waitForFunction(()=>!discoveryActionBusy() && document.getElementById("appContent").contains(document.activeElement));
  const state=()=>p.evaluate(()=>({
    open: document.querySelector(".web-volume-menu").open,
    focus: document.activeElement.id || document.activeElement.tagName,
    level: document.getElementById("audioVolumeSlider").value,
    muted: document.getElementById("audioToggleBtn").dataset.audioState
  }));
  const key = value => p.keyboard.press(value);
  const close = async () => {
    const {level, muted} = await state();
    await key("Escape");
    assert.deepEqual(await state(), {open:false,focus:"SUMMARY",level,muted});
    assert.equal(await range.isVisible(), false);
  };
  await summary.click();
  await range.click();
  assert.equal((await state()).open, true);
  assert.equal((await state()).level, "50");
  await close();
  await key("Enter");
  assert.equal((await state()).open, true);
  await key("Tab");
  assert.equal((await state()).focus, "audioVolumeSlider");
  await key("ArrowRight");
  assert.equal((await state()).level, "51");
  await key("Shift+Tab");
  assert.equal((await state()).focus, "SUMMARY");
  await key("Tab");
  await key("Home");
  await close();
  assert.equal((await state()).level, "0");
  await key("Space");
  await key("Tab");
  await key("End");
  for(let i=0;i<20;i++)await key("ArrowLeft");
  assert.equal((await state()).level, "80");
  await key("Tab");
  assert.equal((await state()).focus, "uiEffectsToggle");
  const beforeEffects = await state();
  await key("Space");
  assert.equal(await p.locator("#uiEffectsToggle").isChecked(), false);
  assert.equal(await p.evaluate(() => localStorage.getItem("sonic:interface-sounds:v1")), "off");
  assert.equal((await state()).muted, beforeEffects.muted);
  assert.equal((await state()).level, beforeEffects.level);
  await key("Shift+Tab");
  assert.equal((await state()).focus, "audioVolumeSlider");
  await key("Tab");
  await key("Tab");
  await p.waitForFunction(()=>!document.querySelector(".web-volume-menu").open);
  assert.equal((await state()).open, false);
  assert.notEqual((await state()).focus, "audioVolumeSlider");
  const mute = p.locator("#audioToggleBtn");
  await mute.click();
  assert.equal((await state()).muted,"off");
  await summary.focus();
  await key("Enter");
  await key("Tab");
  assert.equal((await state()).focus, "audioVolumeSlider");
  await close();
  assert.equal((await state()).muted,"off");
  assert.equal((await state()).level, "80");
  await summary.click();
  await p.mouse.click(8,8);
  assert.equal((await state()).open,false);
  await p.setViewportSize({width:393,height:852});
  await summary.click();
  const effects = p.locator("#uiEffectsToggle");
  const box = await effects.boundingBox();
  assert(box && box.x >= 0 && box.x + box.width <= 393 && box.y + box.height <= 852);
  await effects.click();
  assert.equal(await effects.isChecked(), true);
  assert.equal((await state()).muted, "off");
  assert.equal(await p.evaluate(() => localStorage.getItem("sonic:interface-sounds:v1")), "on");
  // Exercise the actual production envelope at maximum volume. Offline audio
  // has no output device. The live context stays disconnected throughout.
  const peaks = await p.evaluate(async () => {
    const levels = {};
    const originalContext = audioContext, originalFx = audioFxGain;
    try {
      for (const [name, cue] of uiCues) {
        const ctx = new OfflineAudioContext(2, 9600, 48000);
        audioContext = ctx;
        audioFxGain = ctx.createGain();
        audioFxGain.gain.value = AUDIO_GAIN_PROFILE.fxBusGain * AUDIO_GAIN_PROFILE.masterTarget;
        audioFxGain.connect(ctx.destination);
        spawnUiTone({ ...cue, filterFrequency: cue.frequency, type: "sine" }, 0);
        const data = (await ctx.startRendering()).getChannelData(0);
        const peak = data.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
        levels[name] = { peak, quiet: data.slice(6000).every(v => Math.abs(v) < .00001) };
      }
    } finally { audioContext = originalContext; audioFxGain = originalFx; }
    return levels;
  });
  assert.equal(Object.keys(peaks).length, 5);
  for (const {peak, quiet} of Object.values(peaks)) {
    assert.ok(peak > 0 && peak < .1 && quiet, JSON.stringify(peaks));
  }
  console.log("Offline interface peaks", JSON.stringify(peaks));
  assert.deepEqual(errors,[]);
  console.log(engine,"PASS volume keyboard, Escape, focus return, outside click, mute and level preserved");
}finally{await browser.close();await preview.stop()}
