import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startTestPreviewServer} from './test-preview-server.mjs';
import {assertStyleCatalogContract, EXPECTED_WEB_STYLE_IDS, EXPECTED_WEB_GROUP_COUNT} from './style-catalog-contract.mjs';

// UI regression only: provider traffic is blocked and a populated card uses the
// real renderer with restartPreview:false. This is never audio/swipe evidence.
const requested = process.argv[2] || 'both';
assert.ok(['both', 'webkit', 'chromium'].includes(requested), 'Usage: node scripts/verify-iphone-interface.mjs [both|webkit|chromium]');
const engines = requested === 'both' ? ['webkit', 'chromium'] : [requested];
const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(process.env.SONIC_IPHONE_OUTPUT || path.join(root, '.vercel/iphone-interface-20261214/ui', new Date().toISOString().replaceAll(':', '-')));
await fs.mkdir(output, {recursive: true});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sourcePaths = ['index.html', 'styles.css', 'app.js', 'app.min.js', 'web-visual-refresh.css', 'web-visual-refresh.js', 'scripts/verify-iphone-interface.mjs'];
const sourceHashes = Object.fromEntries(await Promise.all(sourcePaths.map(async file => [file, sha(await fs.readFile(path.join(root, file)))])));
const local = process.env.SONIC_VISUAL_ORIGIN ? null : await startTestPreviewServer();
const base = (process.env.SONIC_VISUAL_ORIGIN || local.baseUrl).replace(/\/$/, '');
const sizes = [{width:320,height:568}, {width:390,height:844}, {width:430,height:932}, {width:768,height:1024}, {width:1440,height:1000}, {width:844,height:390}];
const quickGroups = ['psytrance', 'techno', 'house', 'hip_hop_rap', 'reggae_dub', 'rock_wave'];
const tabs = {discover:'swipeHeroTitle', library:'profileLibraryTitle', djs:'djDiscoveryTitle', news:'dailyNewsTitle', profile:'summaryPanelTitle'};
const report = {kind:'iphone-responsive-ui-regression', startedAt:new Date().toISOString(), base, engines, sizes, sourceHashes, checks:[], pageErrors:[], missingAssets:[], blockedMusicRequests:0, passed:false, limitations:['Layout and controls only, using offline provider responses and one populated UI fixture.', 'Headless WebKit and Chromium are not physical iPhone Safari or the Instagram in-app browser.', 'No audio playback, autoplay, gesture smoothness/FPS, recording identity or cover availability claim.']};
let browser, context, current;
const save = () => fs.writeFile(path.join(output, 'checks.json'), JSON.stringify(report, null, 2)+'\n');

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function enter(page) {
  await page.goto(`${base}/?qa=1&lang=pt&recommendation=0`, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => typeof setActiveAppTab === 'function');
  for (const selector of ['#privacyEssentialBtn', '#languageScreen [data-lang="pt"]', '#authGuestBtn', '#usageGuideContinueBtn', '#tasteCalibrationSkipBtn']) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator('html.sonic-web-refresh').waitFor();
  await page.locator('#discoverQuickGenres').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => scrollTo({top:0, behavior:'instant'}));
  await settle(page);
}

async function layout(page) {
  return page.evaluate(() => {
    const rect = node => {if (!node) return null; const r=node.getBoundingClientRect(); return {left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height};};
    const nav=document.getElementById('appTabBar'), hero=document.querySelector('#appContent > .hero');
    return {viewport:{width:innerWidth,height:innerHeight}, scrollY, documentWidth:document.documentElement.scrollWidth, bodyWidth:document.body.scrollWidth, nav:rect(nav), header:rect(hero), navPosition:getComputedStyle(nav).position, targets:Array.from(nav.querySelectorAll('[data-primary-app-tab]')).map(node=>{const r=node.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2, hit=document.elementFromPoint(x,y);return {tab:node.dataset.appTabTarget,...rect(node),hit:node===hit||node.contains(hit)};})};
  });
}

function assertGeometry(state, phone, message) {
  const detail = `${message}: ${JSON.stringify(state)}`;
  assert.ok(state.documentWidth <= state.viewport.width+1 && state.bodyWidth <= state.viewport.width+1, 'Horizontal overflow '+detail);
  assert.equal(state.targets.length, 5, detail);
  assert.ok(state.targets.every(t=>t.width>=43.9&&t.height>=43.9&&t.left>=-1&&t.right<=state.viewport.width+1&&t.top>=-1&&t.bottom<=state.viewport.height+1&&t.hit), 'Navigation targets must be visible, >=44px and unobscured '+detail);
  if (phone) {
    assert.equal(state.navPosition, 'fixed', 'Phone navigation must stay fixed '+detail);
    assert.ok(Math.abs(state.nav.bottom-state.viewport.height)<=1&&Math.abs(state.nav.left)<=1&&Math.abs(state.nav.right-state.viewport.width)<=1, 'Phone navigation is not anchored to the viewport '+detail);
    assert.ok(state.header.height<=90, 'Phone header exceeds90px '+detail);
  }
}

async function assertControlTargets(page, selectors, message) {
  const targets=await page.locator(selectors).evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return {id:n.id||n.className,width:r.width,height:r.height};}));
  assert.ok(targets.length&&targets.every(t=>t.width>=43.9&&t.height>=43.9), `${message}: touch targets ${JSON.stringify(targets)}`);
  return targets;
}

try {
  for (const engine of engines) {
    browser=await playwright[engine].launch(process.env.SONIC_CHROMIUM_EXECUTABLE&&engine==='chromium'?{executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE}:{});
    for (const size of sizes) {
      const phone=size.width<=760, name=`${engine}-${size.width}x${size.height}`;
      current={engine,...size,phone,passed:false}; report.checks.push(current);
      context=await browser.newContext({viewport:size, hasTouch:true, locale:'pt-BR', reducedMotion:'reduce', colorScheme:'dark', serviceWorkers:'block'});
      const page=await context.newPage();
      page.on('pageerror', e=>report.pageErrors.push({case:name,message:e.message}));
      page.on('response', response=>{const url=new URL(response.url()); if(url.origin===new URL(base).origin&&/\.(?:css|js|png|woff2?)(?:\?|$)/.test(url.pathname)&&response.status()>=400)report.missingAssets.push({case:name,url:response.url(),status:response.status()});});
      await page.route('**/*', route=>{
        const request=route.request(),url=new URL(request.url());
        if (['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)) return route.continue();
        if (url.origin!==new URL(base).origin||request.resourceType()==='media') {report.blockedMusicRequests++; return route.abort();}
        if (url.pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,enabled:false,items:[],tracks:[],count:0}});
        return route.continue();
      });
      await page.addInitScript(()=>localStorage.setItem('sonic_search:privacy:analytics:v1','no'));
      await enter(page);
      current.initial=await layout(page); assertGeometry(current.initial,phone,name+'/initial');
      current.touchTargets=await assertControlTargets(page, '#appTabBar [data-primary-app-tab], .hero button, .web-volume-menu > summary, #topSwipeSurpriseBtn, #discoverFiltersBtn, .discover-genre-tile',name);
      if(phone) {
        const entrance=await page.locator('#topSwipeSurpriseBtn').boundingBox();
        assert.ok(entrance&&entrance.y>=current.initial.header.bottom-1&&entrance.y+entrance.height<=current.initial.nav.top-8, `First listening CTA must fit above bottom navigation: ${JSON.stringify({name,entrance,layout:current.initial})}`);
        assert.ok(await page.locator('#discoverGenreSearch').evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=16),'Phone search input must not trigger iOS small-text zoom');
        assert.ok(await page.locator('#webStyleCategory').evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=16),'Phone category control must not trigger small-text zoom');
        await page.evaluate(()=>showToast('Preferências atualizadas.'));
        await page.locator('#toast').waitFor({state:'visible'});
        current.toast=await page.locator('#toast').boundingBox();
        assert.ok(current.toast&&current.toast.height<=96&&current.toast.y>=0&&current.toast.y+current.toast.height<=current.initial.nav.top-4,'A feedback toast must stay compact and above navigation');
        assertGeometry(await layout(page),phone,name+'/toast-visible');
      }
      const order=await page.evaluate(()=>{
        const browser=document.getElementById('discoverGenreBrowser'),quick=document.getElementById('discoverQuickGenres');
        return {browserBeforeQuick:Boolean(browser.compareDocumentPosition(quick)&Node.DOCUMENT_POSITION_FOLLOWING),browserTop:browser.getBoundingClientRect().top,quickTop:quick.getBoundingClientRect().top};
      });
      assert.equal(order.browserBeforeQuick,phone,'Search/quick genre order must adapt at the mobile breakpoint: '+JSON.stringify({name,order}));
      current.searchOrder=order;
      const catalog=await page.locator('#webStylePicker button[data-web-picker-style]').evaluateAll(nodes=>nodes.map(n=>n.dataset.webPickerStyle));
      assertStyleCatalogContract(catalog); current.catalogStyles=catalog.length;
      assert.equal(catalog.length,EXPECTED_WEB_STYLE_IDS.length);
      current.initialOpenGroups=await page.locator('#webStylePicker details.web-style-picker__group[open]').count();
      assert.equal(current.initialOpenGroups,phone?0:EXPECTED_WEB_GROUP_COUNT,'Phones initially collapse subgenres; larger layouts retain the complete open catalog');
      const summaries=await page.locator('#webStylePicker details.web-style-picker__group > summary').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return{height:r.height,width:r.width};}));
      assert.equal(summaries.length,EXPECTED_WEB_GROUP_COUNT);
      assert.ok(summaries.every(r=>r.height>=43.9&&r.width>=43.9),'Each collapsed genre summary must remain reachable as a44px target');
      assert.deepEqual(await page.locator('[data-quick-genre]').evaluateAll(nodes=>nodes.map(n=>n.dataset.quickGenre)),quickGroups);
      if([390,430,1440].includes(size.width))await page.screenshot({path:path.join(output,`${name}-home.png`)});

      // All five original controls must still work from a scrolled page.
      current.tabs=[];
      for(const [tab,titleId] of Object.entries(tabs)) {
        await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
        await settle(page); const scrolled=await layout(page);assertGeometry(scrolled,phone,name+'/'+tab+'/before-tap');
        if(phone)assert.ok(Math.abs(scrolled.nav.top-current.initial.nav.top)<=1,'Fixed navigation moved with its header/containing block');
        await page.locator(`#appTabBar [data-app-tab-target="${tab}"]`).tap();
        await page.waitForFunction(tab=>currentActiveAppTabName()===tab,tab);
        await page.waitForFunction(id=>{
          const title=document.getElementById(id),hero=document.querySelector('#appContent > .hero'),nav=document.getElementById('appTabBar');if(!title||!title.getClientRects().length)return false;
          const t=title.getBoundingClientRect(),h=hero.getBoundingClientRect(),n=nav.getBoundingClientRect();
          const bottom=getComputedStyle(nav).position==='fixed'?n.top:innerHeight;
          return t.top>=Math.max(0,h.bottom)-1&&t.bottom<=bottom-1;
        },titleId,{timeout:3500});
        const state=await layout(page);assertGeometry(state,phone,name+'/'+tab+'/after-tap');
        const active=await page.locator(`#appTabBar [data-app-tab-target="${tab}"]`).getAttribute('aria-pressed');assert.equal(active,'true');
        current.tabs.push({tab,passed:true,layout:state});
        if([390,430,1440].includes(size.width))await page.screenshot({path:path.join(output,`${name}-${tab}.png`)});
      }

      await page.locator('#appTabBar [data-app-tab-target="discover"]').tap();
      await page.locator('#webStyleCategory').selectOption('');
      await page.locator('#discoverGenreSearch').fill('psycore');
      await page.locator('#discoverGenreResults button[data-discover-style="psycore"]').waitFor({state:'visible'});
      assert.equal(await page.locator('#discoverQuickGenres').isVisible(),false,'Search must hide the quick genre grid');
      await page.locator('#discoverGenreClear').click();
      assert.equal(await page.locator('#discoverGenreSearch').inputValue(),'');
      await page.locator('#discoverQuickGenres').waitFor({state:'visible'});
      await page.locator('#discoverGenreSearch').fill('reggae');
      assert.equal(await page.locator('#discoverQuickGenres').isVisible(),false);
      await page.locator('#discoverGenreSearch').press('Escape');
      assert.equal(await page.locator('#discoverGenreSearch').inputValue(),'');
      await page.locator('#discoverQuickGenres').waitFor({state:'visible'});
      const selectedBefore=await page.locator('#style').inputValue();
      current.quickGenreChecks=[];
      for(const group of quickGroups) {
        await page.locator(`[data-quick-genre="${group}"]`).click();
        assert.equal(await page.locator('#webStyleCategory').inputValue(),group);
        assert.equal(await page.locator('#style').inputValue(),selectedBefore,'Genre browsing must not silently select/play a subgenre');
        assert.equal(await page.locator('[data-quick-genre][aria-pressed="true"]').count(),1);
        const shown=await page.locator('.web-style-picker__group:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.styleGroup));assert.deepEqual(shown,[group]);
        if(group==='psytrance')assert.equal(await page.locator('#webStylePicker [data-web-picker-style="psycore"]').isVisible(),true);
        assert.equal(await page.locator(`#webStylePicker details[data-style-group="${group}"]`).evaluate(n=>n.open),true,'Choosing a quick genre must open its real subgenre group');
        current.quickGenreChecks.push({group,passed:true});
      }
      await page.locator('#webStyleCategory').selectOption('');
      assertStyleCatalogContract(await page.locator('#webStylePicker button[data-web-picker-style]').evaluateAll(nodes=>nodes.map(n=>n.dataset.webPickerStyle)));

      // Actual app renderer, offline layout fixture. No play/success mocks.
      await page.waitForFunction(()=>!discoveryActionBusy());
      await page.evaluate(()=>{
        const track=CURATED_FRIENDLY_OPENING_TRACKS.find(isTrackEligibleForRecommendation);if(!track)throw Error('No eligible recording for populated UI fixture');
        stopPlaybackForFeedbackTransition('iphone_layout_fixture');setActiveAppTab('discover');firstRecommendationCompleted=true;
        restoreRecommendationSurfaceSnapshot({track,prefs:normalizeRecommendationPrefs({style:track.style}),discovery:null},{restartPreview:false});
      });
      await page.locator('#topSwipeCard:not(.is-empty)').waitFor();
      await page.locator('#topSwipeCard + .swipe-hero-actions').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await settle(page);
      current.populated=await page.locator('#topSwipePassBtn,#topSwipeLikeBtn,#topSwipeSurpriseBtn').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return{id:node.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,hit:node===hit||node.contains(hit)};}));
      const populatedLayout=await layout(page),safeBottom=phone?populatedLayout.nav.top:populatedLayout.viewport.height;
      assert.ok(current.populated.every(r=>r.width>=43.9&&r.height>=43.9&&r.left>=-1&&r.right<=size.width+1&&r.top>=Math.max(0,populatedLayout.header.bottom)-1&&r.bottom<=safeBottom-4&&r.hit),'Populated feedback controls must be reachable above navigation: '+JSON.stringify({name,populated:current.populated,layout:populatedLayout}));
      if([390,430,1440].includes(size.width))await page.screenshot({path:path.join(output,`${name}-populated.png`)});
      await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));await settle(page);
      const end=await layout(page);assertGeometry(end,phone,name+'/populated-document-end');
      if(phone) {
        current.lastContent=await page.evaluate(()=>{
          const nodes=Array.from(document.querySelectorAll('#appContent .app-tab-panel.active :is(button,a,input,select,textarea)')).filter(n=>n.getClientRects().length&&!n.closest('[hidden],.hidden'));
          const candidates=nodes.map(n=>{const r=n.getBoundingClientRect();return{id:n.id||n.tagName,bottom:r.bottom,height:r.height};}).filter(r=>r.height>0).sort((a,b)=>b.bottom-a.bottom);
          return {last:candidates[0]||null,navTop:document.getElementById('appTabBar').getBoundingClientRect().top};
        });
        assert.ok(current.lastContent.last&&current.lastContent.last.bottom<=current.lastContent.navTop-8,'Last active-page control must not be covered at scroll end: '+JSON.stringify({name,...current.lastContent}));
      }
      current.passed=true;await save();console.log(JSON.stringify({event:'LAYOUT_PASSED',case:name,styles:current.catalogStyles,tabs:current.tabs.length}));await context.close();context=null;
    }
    await browser.close();browser=null;
  }
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.missingAssets,[]);
  report.sourceChanges=[];for(const file of sourcePaths)if(sha(await fs.readFile(path.join(root,file)))!==sourceHashes[file])report.sourceChanges.push(file);
  assert.deepEqual(report.sourceChanges,[],'UI sources changed during the run; do not accept mixed candidates');
  report.passed=true;
} catch(error) {
  report.failure={name:error.name,message:error.message,stack:error.stack};
  if(current)current.failure=report.failure;
  if(context)await context.pages()[0]?.screenshot({path:path.join(output,'first-failure.png')}).catch(()=>{});
  process.exitCode=1;
} finally {
  await context?.close();await browser?.close();await local?.stop();report.finishedAt=new Date().toISOString();await save();
  console.log(JSON.stringify({passed:report.passed,layouts:report.checks.filter(c=>c.passed).length,expectedLayouts:engines.length*sizes.length,output,failure:report.failure?.message}));
}
