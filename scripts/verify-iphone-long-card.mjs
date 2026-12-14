import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startTestPreviewServer} from './test-preview-server.mjs';

// Synthetic PRESENTATION fixtures through the real swipe-card renderer only.
// No catalog insertion, provider/recording identity, media URL or audio proof.
const engineArg=process.argv[2]||'both';assert.ok(['both','webkit','chromium'].includes(engineArg));
const engines=engineArg==='both'?['webkit','chromium']:[engineArg],pw=await import(process.env.SONIC_PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url)),hash=b=>createHash('sha256').update(b).digest('hex');
const out=path.resolve(process.env.SONIC_IPHONE_LONG_OUTPUT||path.join(root,'.vercel/iphone-ui-20261214/long-card',new Date().toISOString().replaceAll(':','-')));await fs.mkdir(out,{recursive:true});
const files=['index.html','app.js','app.min.js','web-visual-refresh.css','web-visual-refresh.js','web-swipe.css','scripts/verify-iphone-long-card.mjs'];
const sources=Object.fromEntries(await Promise.all(files.map(async f=>[f,hash(await fs.readFile(path.join(root,f)))])));
const local=process.env.SONIC_VISUAL_ORIGIN?null:await startTestPreviewServer(),base=(process.env.SONIC_VISUAL_ORIGIN||local.baseUrl).replace(/\/$/,'');
const sizes=[{width:320,height:568},{width:390,height:744},{width:402,height:716},{width:430,height:844}];
const fixtures=[{id:'short-before',song:'Dovic a Moda',artist:'DJ Erycox',label:'Point Records'},{id:'native-long-text',song:'We Came, We Saw... (Hannah Laing Remix)',artist:'Lisa Lashes',label:'We Came, We Saw... (Hannah Laing Remix) - Single'},{id:'short-after',song:'Urban Adn',artist:'DJ Marfox',label:'Enchufada'}];
const report={kind:'synthetic-long-swipe-card-layout-regression',startedAt:new Date().toISOString(),engines,sizes,fixtures,sources,cases:[],pageErrors:[],passed:false,scope:'Synthetic text only; real updateSwipeFeedbackCard renderer; no music/provider/recording identity or playback evidence; one initial scroll and no helper scrolling between replacements.'};
let browser,context,current;const save=()=>fs.writeFile(path.join(out,'checks.json'),JSON.stringify(report,null,2)+'\n');
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
try {
  for(const engine of engines) {
    browser=await pw[engine].launch(engine==='chromium'&&process.env.SONIC_CHROMIUM_EXECUTABLE?{executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE}:{});
    for(const size of sizes) {
      current={engine,...size,steps:[],passed:false};report.cases.push(current);
      context=await browser.newContext({viewport:size,hasTouch:true,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block'});const page=await context.newPage();
      page.on('pageerror',e=>report.pageErrors.push({engine,...size,message:e.message}));
      await page.route('**/*',route=>{const r=route.request(),u=new URL(r.url());if(['fonts.googleapis.com','fonts.gstatic.com'].includes(u.hostname))return route.continue();if(u.origin!==new URL(base).origin||r.resourceType()==='media')return route.abort();if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,enabled:false,items:[],tracks:[],count:0}});return route.continue();});
      await page.addInitScript(()=>localStorage.setItem('sonic_search:privacy:analytics:v1','no'));
      await page.goto(`${base}/?qa=1&lang=pt&recommendation=0`,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof updateSwipeFeedbackCard==='function');
      for(const s of ['#privacyEssentialBtn','#languageScreen [data-lang="pt"]','#authGuestBtn','#usageGuideContinueBtn','#tasteCalibrationSkipBtn'])if(await page.locator(s).isVisible())await page.locator(s).click();
      await page.locator('html.sonic-web-refresh').waitFor();await page.evaluate(()=>document.fonts.ready);
      await page.evaluate(()=>{
        const base=CURATED_FRIENDLY_OPENING_TRACKS.find(isTrackEligibleForRecommendation);if(!base)throw Error('No eligible base for presentation properties');
        stopPlaybackForFeedbackTransition('synthetic_long_card_layout');setActiveAppTab('discover');firstRecommendationCompleted=true;
        window.__longCardUi={base,baseBefore:JSON.stringify(base),presentation:Object.fromEntries(['bpm','energy','vibe','vocals'].map(k=>[k,base[k]])),mediaBefore:Array.from(document.querySelectorAll('audio,video')).map(n=>({id:n.id,src:n.getAttribute('src')}))};
      });
      for(const [index,fixture]of fixtures.entries()) {
        await page.evaluate(f=>{
          // Deliberately omit recording IDs, source tags, URLs and catalog metadata.
          const track={...window.__longCardUi.presentation,...f,style:'hard_dance'};
          currentRecommendation=track;lastPrefs=normalizeRecommendationPrefs({style:track.style});updateSwipeFeedbackCard(track,lastPrefs);
        },fixture);await settle(page);
        if(index===0){await page.locator('#topSwipeCard + .swipe-hero-actions').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await settle(page);}
        const geometry=await page.evaluate(()=>{
          const rect=n=>{const r=n.getBoundingClientRect();return{top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};
          const card=document.getElementById('topSwipeCard'),title=document.getElementById('topSwipeTitle'),meta=document.getElementById('topSwipeMeta'),nav=document.getElementById('appTabBar'),hero=document.querySelector('#appContent > .hero');
          return {scrollY,card:rect(card),title:rect(title),fullTitle:title.textContent,fullMetadata:meta.textContent,metadata:rect(meta),nav:rect(nav),hero:rect(hero),documentWidth:document.documentElement.scrollWidth,cardBackground:getComputedStyle(card).backgroundColor,
            controls:['topSwipePassBtn','topSwipeLikeBtn','topSwipeSurpriseBtn'].map(id=>{const n=document.getElementById(id),r=rect(n),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return{id,...r,hit:n===hit||n.contains(hit)};}),
            baseUnchanged:JSON.stringify(window.__longCardUi.base)===window.__longCardUi.baseBefore,mediaUnchanged:JSON.stringify(Array.from(document.querySelectorAll('audio,video')).map(n=>({id:n.id,src:n.getAttribute('src')})))===JSON.stringify(window.__longCardUi.mediaBefore)};
        });current.steps.push({fixture:fixture.id,...geometry});
        assert.equal(geometry.fullTitle,fixture.song,'Full title must remain in the DOM despite visual clamping');assert.ok(geometry.fullMetadata.includes(fixture.artist)&&geometry.fullMetadata.includes(fixture.label),'Full artist and release text remain in the DOM');
        assert.ok(geometry.baseUnchanged&&geometry.mediaUnchanged,'Presentation fixtures must not mutate the catalog base or media source');
        assert.ok(geometry.documentWidth<=size.width+1,'Long text must not cause horizontal overflow');
        assert.ok(['transparent','rgba(0, 0, 0, 0)'].includes(geometry.cardBackground),'Swipe card must remain transparent');
        assert.ok(geometry.controls.every(r=>r.width>=43.9&&r.height>=43.9&&r.left>=-1&&r.right<=size.width+1&&r.top>=Math.max(0,geometry.hero.bottom)-1&&r.bottom<=geometry.nav.top-4&&r.hit),'Controls must remain44px, visible and uncovered without another scroll: '+JSON.stringify(current.steps.at(-1)));
        // Independent envelope from the failed native run: card top256pt,
        // actual navigation top707pt. Check whole votes, not their centers.
        if(size.width===402)assert.ok(geometry.controls.filter(r=>r.id!=='topSwipeSurpriseBtn').every(r=>256+r.bottom-geometry.card.top<=707-4),'Vote bottoms exceed the observed native failure envelope');
        if(index){const first=current.steps[0];for(const key of ['height','top'])assert.ok(Math.abs(geometry.card[key]-first.card[key])<=1,'Card '+key+' changed between short and long text');assert.ok(Math.abs(geometry.scrollY-first.scrollY)<=1,'Replacement moved page position');for(let n=0;n<geometry.controls.length;n++)assert.ok(Math.abs(geometry.controls[n].top-first.controls[n].top)<=1,'Replacement displaced a control');}
        await page.screenshot({path:path.join(out,`${engine}-${size.width}x${size.height}-${fixture.id}.png`)});
      }
      current.passed=true;await save();console.log(JSON.stringify({event:'LONG_CARD_PASSED',engine,...size,fixtures:current.steps.length}));await context.close();context=null;
    }
    await browser.close();browser=null;
  }
  assert.deepEqual(report.pageErrors,[]);report.sourceChanges=[];for(const f of files)if(hash(await fs.readFile(path.join(root,f)))!==sources[f])report.sourceChanges.push(f);assert.deepEqual(report.sourceChanges,[],'Candidate changed during verification');report.passed=true;
} catch(e){report.failure={name:e.name,message:e.message,stack:e.stack};if(current)current.failure=report.failure;await context?.pages()[0]?.screenshot({path:path.join(out,'first-failure.png')}).catch(()=>{});process.exitCode=1;}
finally{await context?.close();await browser?.close();await local?.stop();report.finishedAt=new Date().toISOString();await save();console.log(JSON.stringify({passed:report.passed,cases:report.cases.filter(c=>c.passed).length,expectedCases:engines.length*sizes.length,out,failure:report.failure?.message}));}
