import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Exercise the real web entry path (no qa flag). Only synthetic account data
// is used. Keep the latency on the social endpoints identical across runs.
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer({staticRoot:process.env.COMPARE_ROOT});
const browser = await pw[process.argv[2] || "webkit"].launch();
const runs = Number(process.env.RUNS || 1);
const latency = 120;
const samples = { guest:[], returning:[] };
try {
  for (let i = 0; i < runs; i++) for (const mode of Object.keys(samples)) {
    const context = await browser.newContext({ viewport:{width:1440,height:900},locale:"pt-BR", serviceWorkers:"block" });
    const page = await context.newPage();
    const errors = [], calls = [];
    page.on("pageerror", err => errors.push(err.message));
    const user = { id:"testuser", app_metadata:{provider:"google"}, user_metadata:{name:"Teste"} };
    const taste = {status:"skipped",updatedAt:"2026-01-01T00:00:00Z"};
    await context.addInitScript(({mode,user,taste}) => {
      localStorage.setItem("sonic_search:privacy:analytics:v1","no");
      if (mode === "returning") {
        localStorage.setItem("neonpulse:user:v1",JSON.stringify({mode:"google",providerId:user.id,username:"Teste"}));
        localStorage.setItem("neonpulse:initialEntryCompleted:v1","yes");
        localStorage.setItem("neonpulse:socialSession:v1",JSON.stringify({user,access_token:"fixture",expires_at:Date.now()/1000+3600}));
        localStorage.setItem("sonic_search:initialTasteCalibration:v1:google:"+user.id,JSON.stringify(taste));
      }
      const tick = () => {
        const panel = document.querySelector("#appContent");
        if (panel?.getClientRects().length && document.querySelector("#introScreen.hidden") && document.querySelector('[data-app-tab-target="tv"]')?.getClientRects().length)
          requestAnimationFrame(() => {window.entryTime = Math.round(performance.now());});
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, {mode,user,taste});
    await context.route("**/*", async route => {
      const req=route.request(), {origin,pathname}=new URL(req.url());
      if(origin!==server.baseUrl || req.resourceType()==="media") return route.abort();
      if (pathname === "/api/social-config") {
        calls.push("config");
        await delay(latency);
        return route.fulfill({json:{enabled:true,providers:["google"],supabaseUrl:origin,supabaseAnonKey:"fixture",features:{}}});
      }
      if(pathname.startsWith("/rest/")) {
        calls.push(req.method()+" "+pathname.split("/").at(-1));
        await delay(latency);
        return route.fulfill({json:pathname.endsWith("/taste_snapshots")?[{preferences:{initialTasteCalibration:taste}}]:[]});
      }
      if (pathname.startsWith("/api/")) return route.fulfill({json:{ok:true, enabled:false, items:[], tracks:[], count:0}});
      return route.continue();
    });
    await page.goto(server.baseUrl+"/?lang=pt", {waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.entryTime, null,{timeout:9000});
    const ms = await page.evaluate(()=>window.entryTime);
    samples[mode].push(ms);
    console.log(mode,ms, "ms", calls.join(", "));
    if (mode==="returning") {
      assert(calls.includes("GET taste_snapshots"));
      if (!process.env.COMPARE_ROOT) {
        assert(!calls.includes("POST profiles"), "Profile uploads blocked entry");
        await page.waitForFunction(()=>socialState.librarySyncPhase==="synced" || socialState.librarySyncPhase==="error",null,{timeout:10000});
        assert.equal(calls.filter(c=>c==="config").length,1);
        assert(calls.indexOf("GET likes")>=0 && calls.indexOf("POST profiles")>calls.indexOf("GET likes"),calls.join(", "));
        assert(calls.indexOf("GET track_feedback")>=0 && calls.indexOf("POST profiles")>calls.indexOf("GET track_feedback"));
        assert.equal(await page.evaluate(()=>librarySessionMatchesOnlineAccount()),true);
      }
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log(JSON.stringify({latency,samples}));
} finally {
  await browser.close();
  await server.stop();
}
