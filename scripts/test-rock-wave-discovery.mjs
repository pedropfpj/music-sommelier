// Acceptance against the separate local preview, with original remote audio.
// No application functions, provider replies, audio properties or events are mocked.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const origin=process.env.STYLES_PREVIEW_URL || 'http://127.0.0.1:8803';
const outputDir='.vercel/rock-wave-acceptance';
const reportPath=process.env.STYLES_ACCEPTANCE_REPORT || `${outputDir}/result.json`;
const browser=await chromium.launch({headless:true,executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const contexts=[],pages=[],errors=[],samples=[];
await fs.mkdir(outputDir,{recursive:true});
async function login(name) {
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});contexts.push(context);
 const page=await context.newPage();pages.push(page);page.setDefaultTimeout(20000);page.on('pageerror',err=>errors.push(err.message));
 await page.goto(origin+'/__lab');await page.getByRole('link',{name:'Entrar como '+name,exact:true}).click();
 await page.waitForFunction(()=>typeof friendsController!=='undefined' && friendsController && socialState.session?.user?.id);
 await page.locator('#tasteCalibrationSkipBtn').waitFor({timeout:3000}).then(()=>page.locator('#tasteCalibrationSkipBtn').click()).catch(()=>{});
 await page.locator('#appContent').waitFor({state:'visible'});return page;
}
async function choose(page,style,label) {
 await page.locator('#rockWavePreviewFilters').click();await page.locator('#swipeStyleSearch').fill(label);
 const pill=page.locator(`[data-swipe-style="${style}"]`);await pill.waitFor();
 await pill.click();
 await page.waitForFunction(style=>currentActiveAppTabName()==='discover' && currentRecommendation?.style===style && trackPreview.readyState>=2 && trackPreview.duration>0,style,{timeout:45000});
 if(await page.evaluate(()=>trackPreview.paused))await page.locator('#previewPlayBtn').click();
 await page.waitForFunction(()=>!trackPreview.paused && trackPreview.currentTime>.25,null,{timeout:12000});
 const sample=await page.evaluate(()=>({style:currentRecommendation.style,artist:currentRecommendation.artist,title:currentRecommendation.song,source:trackPreview.currentSrc,time:trackPreview.currentTime,duration:trackPreview.duration,recordingId:trackAppleRecordingId(currentRecommendation),proof:Boolean(reviewedCatalogRecording(currentRecommendation)),selected:styleEl.value,snapshot:friendsTrackSnapshot()}));
 assert.equal(sample.style,style);if(style!=='house')assert.ok(sample.proof);assert.equal(sample.selected,style);assert.ok(sample.source.startsWith('https://audio-ssl.itunes.apple.com/'));if(style!=='house')assert.ok(sample.recordingId);samples.push(sample);return sample;
}
try {
 const ana=await login('Ana');
 assert.equal(await ana.locator('#style option').count(),173); // blank + 172 styles
 for(const [style,label]of [['rock','Rock'],['punk','Punk Rock'],['new_wave','New Wave'],['darkwave','Dark Wave']]) {
  const first=await choose(ana,style,label);const second=await choose(ana,style,label);
  assert.notEqual(first.recordingId,second.recordingId,'Next recommendation cannot silently repeat a recording');
  assert.notEqual(first.artist,second.artist,'Samples should broaden artist discovery');
  console.log('PLAYED',style,first.artist,'/',second.artist);
 }
 const saved=await ana.evaluate(()=>({style:styleEl.value,key:sessionProfileKey()}));
 await ana.reload({waitUntil:'domcontentloaded'});
 await ana.waitForFunction(expected=>typeof styleEl!=='undefined'&&styleEl?.value===expected && sessionProfileKey(),saved.style,{timeout:30000});
 assert.equal(await ana.evaluate(()=>sessionProfileKey()),saved.key);console.log('CHECK selected-style preference survives reload');
 await ana.locator('#rockWavePreviewFilters').click();
 for(const [language, otherElectronic, missingBpm] of [
  ['en','Other relevant electronic styles','BPM is not supplied for this selection.'],
  ['es','Otros estilos electrónicos relevantes','Esta selección no informa el BPM.'],
  ['pt','Outros eletrônicos relevantes','BPM não informado nesta seleção.']
 ]) {
  await ana.evaluate(lang=>setLanguage(lang),language);
  await ana.locator('#swipeStyleSearch').fill('newwave');await ana.locator('[data-swipe-style=new_wave]').waitFor();
  await ana.locator('#swipeStyleSearch').fill('punkrock');await ana.locator('[data-swipe-style=punk]').waitFor();
  await ana.locator('#swipeStyleSearch').fill('dark wave');
  const darkWavePill=ana.locator('[data-swipe-style=darkwave]');
  await darkWavePill.waitFor();
  assert.doesNotMatch(await darkWavePill.textContent(),/\d.*BPM/);
  await ana.evaluate(()=>renderStyleInfoBubble('darkwave',{reveal:true}));
  assert.equal(await ana.locator('#styleInfoBpm').textContent(),missingBpm);
  assert.equal(await ana.locator('#style optgroup[data-web-rock-wave]').getAttribute('label'),'Rock / Wave');
  assert.deepEqual(await ana.locator('#style optgroup:not([data-web-rock-wave])').evaluateAll(groups=>groups.map(group=>group.label)),[
   'Psytrance / Trance','Techno','EDM / Festival','House','Drum and Bass / Bass Music','Hard Dance',otherElectronic
  ]);
  assert.equal(await ana.locator('#style option[value=punk]').textContent(),'Punk Rock');
 }
 // Unknown tempo must not be invented or pass a strict BPM request.
 const filters=await ana.evaluate(async()=>{
  const coverage=[];
  for(const style of ['rock','punk','new_wave','darkwave']) {
   await hydrateExternalDatasetPackInBackground({style});
   const rows=reviewedStylePlaybackCandidates({style});
   const bpm='145-155';
   coverage.push({style,rows:rows.length,bpm:rows.map(track=>track.bpmExact),strict:reviewedStylePlaybackCandidates({style,bpm}).length});
  }
  return {coverage,aliases:[normalizeDatasetStyle('Punk Rock'),normalizeDatasetStyle('New Wave'),normalizeDatasetStyle('Dark Wave')],universe:musicUniverseOfTrack({style:'rock'})};
 });
 for(const {style,rows,bpm,strict} of filters.coverage) {
  assert.ok(rows>=8,style);assert.ok(bpm.every(value=>!value),style);assert.equal(strict,0,style);
 }
 assert.ok(await ana.locator('#bpm option[value="145-155"]').isEnabled());
 assert.deepEqual(filters.aliases,['punk','new_wave','darkwave']);assert.equal(filters.universe,'rock_metal');
 // Existing electronic options and their catalog remain available.
 const electronic=await ana.evaluate(async()=>{await hydrateExternalDatasetPackInBackground({style:'house'});return {selectable:selectableSwipeStyle('house'),count:catalog.filter(t=>t.style==='house'&&isTrackEligibleForRecommendation(t)).length};});
 assert.equal(electronic.selectable,'house');assert.ok(electronic.count>0);
 await choose(ana,'house','House');console.log('CHECK existing House discovery and original audio');
 const chosen=await choose(ana,'new_wave','New Wave');
 await ana.locator('#sendTrackToFriendBtn').click();await ana.locator('[data-message-action=choose]').first().click();await ana.locator('#friendMessageText').fill('Descoberta New Wave: prévia com áudio original.');
 await ana.locator('[data-message-form] button[type=submit]').click();await ana.locator('.friend-message-body').filter({hasText:'Descoberta New Wave: prévia com áudio original.'}).last().waitFor();
 const bia=await login('Bia');
 await bia.evaluate(()=>setActiveAppTab('profile'));await bia.locator('#profileFriendsBtn').click();await bia.locator('[data-friends-action=messages]').click();await bia.locator('[data-message-action=choose]').first().click();
 const card=bia.locator('.friend-message').filter({hasText:chosen.title}).last();await card.waitFor();
 await card.locator('[data-message-action=play]').click();
 await bia.waitForFunction(()=>currentActiveAppTabName()==='discover'&&trackPreview.readyState>=2&&trackPreview.duration>0,null,{timeout:45000});
 assert.equal(await bia.locator('#artistName').textContent(),chosen.artist);assert.equal(await bia.locator('#songTitle').textContent(),chosen.title);
 assert.equal(await bia.evaluate(()=>trackAppleRecordingId(currentRecommendation)),chosen.recordingId,'Friend recipient must keep the same Apple recording');
 assert.equal(await bia.locator('#socialCommentsInput').inputValue(),'');
 console.log('CHECK New Wave share delivered privately and opened with identical provider recording ID');
 for(const width of [393,1440]) {
  await ana.setViewportSize({width,height:width===393?852:960});await ana.locator('#rockWavePreviewFilters').click();await ana.locator('#swipeStyleSearch').fill('');
  await ana.locator('[data-web-rock-wave]').count();
  const size=await ana.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(size.width<=size.viewport+1,JSON.stringify(size));
  await ana.screenshot({path:`${outputDir}/styles-${width}.png`,fullPage:true});
 }
 const native=await browser.newContext();contexts.push(native);const np=await native.newPage();await np.addInitScript(()=>window.SONIC_SEARCH_APP_STORE_MODE=true);await np.goto(origin+'/?qa=1&lang=pt&recommendation=0');await np.waitForFunction(()=>typeof getAllSelectableStyles==='function'&&getAllSelectableStyles().length>0);
 assert.equal(await np.locator('#style option[value=rock]').count(),0);assert.equal(await np.locator('#style option[value=punk]').count(),0);assert.equal(await np.locator('#style option[value=new_wave]').count(),0);
 assert.match(await np.evaluate(()=>styleBpmInfoText('darkwave')),/80-130 BPM/);
 assert.deepEqual(errors,[]);
 await fs.writeFile(reportPath,JSON.stringify({passed:true,origin,samples,filters,electronic,checks:['normal searchable style selector','two distinct original-audio samples per style','provider-bound recording proof','preference persistence','PT/EN/ES and correct genre groups','unknown BPM disclosures and strict filters','electronic options/catalog and real House playback preserved','private share with exact Apple recording ID','393 and 1440px layouts','native selector and Dark Wave BPM unchanged'],errors},null,2)+'\n');
 console.log('PASS Rock/Wave discovery, actual provider playback, preferences, filters, sharing and responsive/native isolation.');
} catch(err) {
 for(const [i,p]of pages.entries()) {await p.screenshot({path:`${outputDir}/failure-${i}.png`,fullPage:true}).catch(()=>{});const state=await p.evaluate(()=>({tab:currentActiveAppTabName(),style:styleEl.value,track:currentRecommendation&&{artist:currentRecommendation.artist,title:currentRecommendation.song,style:currentRecommendation.style},reviewed:[...reviewedStyleCatalogs.keys()],counts:['rock','punk','new_wave','darkwave'].map(style=>[style,catalog.filter(t=>t.style===style).length,catalog.filter(t=>t.style===style&&isTrackEligibleForRecommendation(t)).length]),audio:{src:trackPreview.currentSrc,readyState:trackPreview.readyState,error:trackPreview.error?.code},body:document.body.innerText.slice(-3500)})).catch(()=>null);console.log(JSON.stringify({i,state,errors}));}
 throw err;
} finally {await browser.close();}
