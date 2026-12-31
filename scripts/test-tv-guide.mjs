import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { startTestPreviewServer } from "./test-preview-server.mjs";
import P from "../sonic-tv-program.js";

// The full TV guide with the real local catalog and a controlled local clock.
// No media, account requests, provider calls or changes to the user's history.
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer();
const browser = await pw[process.argv[2] || "webkit"].launch();
const captures = process.env.TV_GUIDE_SCREENSHOTS;
if (captures) await mkdir(captures,{recursive:true});
try {
  for (const width of [1440, 393, 320]) {
    const mobile = width < 800;
    const context = await browser.newContext({
      viewport:{width,height:mobile?852:960},isMobile:mobile,hasTouch:mobile,locale:"pt-BR",
      serviceWorkers:"block",timezoneId:"America/Sao_Paulo",reducedMotion:"reduce"
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(18000);
    await context.route("**/*",route=>{
      const req = route.request(), url = new URL(req.url());
      if (url.origin!==server.baseUrl || req.resourceType()==="media") return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({json:{enabled:false,items:[],tracks:[]}});
      return route.continue();
    });
    // Thursday evening locally, already Friday in UTC during this edition.
    await page.clock.setFixedTime(new Date("2026-12-31T21:15:00-03:00"));
    await page.goto(server.baseUrl+"/?qa=1&lang=pt&recommendation=0",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.SonicTV && typeof setActiveAppTab==="function");
    for (const id of ["#privacyEssentialBtn",'#languageScreen [data-lang="pt"]',"#authGuestBtn","#usageGuideContinueBtn","#tasteCalibrationSkip"]) {
      const button = page.locator(id);
      if (await button.isVisible()) await button.click();
    }
    await page.locator('#appTabBar [data-app-tab-target="tv"]').click();
    const guide = page.locator("#tvSchedule");
    const filter = page.locator("#tvGenre");
    const days = page.locator("#tvDays button"), rows = page.locator("#tvBands > *");
    await guide.locator("summary").click();
    await filter.waitFor();
    const label = id=>page.locator("#tv"+id).textContent();
    const title = await label("Name");
    assert.equal(await label("Period"),"Quinta · Sonic Search recomenda · 20:00–22:00");
    assert.equal(await label("Theme"),"Techno");
    assert.equal(await label("PastCount"),"0 hoje");
    assert.equal(await days.count(),7);
    assert.equal(await filter.locator("option").count(),11);
    const fit = async ()=>{
      const overflow = await guide.evaluate(node=>[node,...node.querySelectorAll("button,#tvBands,#tvBands span,strong,small,.tv-filter")]
        .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.outerHTML.slice(0,100)));
      assert.deepEqual(overflow,[]);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    };
    const shot = async name=>{
      if (!captures) return;
      await guide.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.waitForFunction(()=>document.fonts.status==="loaded");
      await guide.screenshot({path:path.join(captures,name+"-"+width+".png"),animations:"disabled",scale:"css"});
    };
    await fit();
    await shot("quinta");
    const initial = P.guideFor(new Date(2026,11,31));
    for (const [i,{bands,show}] of initial.entries()) {
      await days.nth(i).click();
      assert.equal(await days.nth(i).getAttribute("aria-pressed"),"true");
      assert.equal(await rows.count(),7);
      assert.equal(await page.locator("#tvBands [aria-current=time]").count(),i===3?1:0);
      for (const [j,entry] of [...bands,show].entries()) {
        const label = await rows.nth(j).innerText();
        assert(label.includes(entry.name) && label.includes(entry.range),label);
        for (const id of entry.genres) assert(label.includes(P.themes[id]),label);
      }
      await fit();
      if (i===2) await shot("quarta");
    }
    for (const genre of Object.keys(P.themes)) {
      await filter.selectOption(genre);
      const matches = initial.flatMap(({bands,show},day)=>[...bands,show].filter(e=>e.genres.includes(genre)).map(e=>({day,e})));
      assert(matches.length>0);
      assert.equal(await rows.count(),matches.length);
      assert(await page.locator("#tvDays").isHidden());
      for (const [i,{day,e}] of matches.entries()) {
        const label = await rows.nth(i).innerText();
        assert(label.includes(P.days[day]) && label.includes(e.name) && label.includes(e.range),label);
      }
      await fit();
      if (genre==="techno") await shot("techno");
      await rows.first().click();
      assert.equal(await filter.inputValue(),"");
      assert.equal(await days.nth(matches[0].day).getAttribute("aria-pressed"),"true");
      assert(await days.nth(matches[0].day).evaluate(el=>el===document.activeElement));
    }
    assert.equal(await label("Name"),title);
    await days.nth(3).click();
    await page.clock.setFixedTime(new Date("2027-01-07T21:15:00-03:00"));
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    const upcoming = P.guideFor(new Date(2027,0,7))[3];
    assert.equal(await label("Period"),"Quinta · Sonic Search recomenda · 20:00–22:00");
    assert.equal(await label("Theme"),"Club & house");
    assert.equal(await rows.nth(6).getAttribute("aria-current"),"time");
    for (const [i,entry] of [...upcoming.bands,upcoming.show].entries()) {
      const row = await rows.nth(i).innerText();
      assert(row.includes(entry.range));
      for (const id of entry.genres) assert(row.includes(P.themes[id]),row);
    }
    await fit();
    await shot("quinta-seguinte");
    await filter.selectOption("house");
    assert.equal(await rows.count(),initial.flatMap(({bands,show})=>[...bands,show].filter(e=>e.genres.includes("techno"))).length);
    assert.equal(await label("PastCount"),"0 hoje");
    assert.equal(await page.locator("#tvFrame iframe").count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS",width,"px, 7 days, 10 genre filters, local weekly rollover, no playback or history changes");
    await context.close();
  }
} finally {
  await browser.close();
  await server.stop();
}
