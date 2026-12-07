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
const newRockStyles = [
 ['alternative_rock','Rock alternativo'],
 ['indie_rock','Indie Rock'],
 ['psychedelic_rock','Rock psicodélico'],
 ['post_punk','Pós-punk'],
 ['classic_rock','Rock clássico'],
 ['hard_rock','Hard Rock'],
 ['grunge','Grunge'],
 ['shoegaze','Shoegaze']
];
const existingStyles = [['rock','Rock'],['punk','Punk Rock'],['new_wave','New Wave'],['darkwave','Dark Wave']];
const webRockStyles = [...existingStyles, ...newRockStyles];
const rockStyleIds = webRockStyles.map(([style])=>style);
await fs.mkdir(outputDir,{recursive:true});
async function login(name) {
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});contexts.push(context);
 const page=await context.newPage();pages.push(page);page.setDefaultTimeout(20000);page.on('pageerror',err=>errors.push(err.message));
 await page.goto(origin+'/__lab');await page.getByRole('link',{name:'Entrar como '+name,exact:true}).click();
 await page.waitForFunction(()=>typeof friendsController!=='undefined' && friendsController && socialState.session?.user?.id);
 await page.locator('#tasteCalibrationSkipBtn').waitFor({timeout:3000}).then(()=>page.locator('#tasteCalibrationSkipBtn').click()).catch(()=>{});
 await page.locator('#appContent').waitFor({state:'visible'});return page;
}
async function openFilters(page) {
 const search = page.locator('#swipeStyleSearch');
 await page.locator('#appContent').waitFor({ state: 'visible' });
 if (!(await search.isVisible())) {
  await page.locator('[data-primary-app-tab][data-app-tab-target="discover"]').click();
  await page.locator('#discoverFiltersBtn').click();
 }
 await search.waitFor({ state: 'visible' });
 return search;
}
async function choose(page,style,label) {
 const search = await openFilters(page);
 await search.fill(label);
 const pill=page.locator(`[data-swipe-style="${style}"]`);await pill.waitFor();
 await pill.click();
 await page.waitForFunction(style=>currentActiveAppTabName()==='discover' && currentRecommendation?.style===style && trackPreview.readyState>=2 && trackPreview.duration>0,style,{timeout:45000});
 if(await page.evaluate(()=>trackPreview.paused))await page.locator('#previewPlayBtn').click();
 await page.waitForFunction(()=>!trackPreview.paused && trackPreview.currentTime>.25,null,{timeout:12000});
 const sample = await page.evaluate(() => {
  const track = currentRecommendation;
  const proof = reviewedCatalogRecording(track);
  return {style:track.style,artist:track.artist,title:track.song,source:trackPreview.currentSrc,
   time:trackPreview.currentTime,duration:trackPreview.duration,recordingId:trackAppleRecordingId(track),
   proof:proof && { recordingId:proof.recordingId, style:proof.style, previewUrl:proof.previewUrl },
   bpm:document.getElementById('topSwipeBpmChip').textContent, bpmRange:track.bpm || '',
   selected:styleEl.value,snapshot:friendsTrackSnapshot()};
 });
 assert.equal(sample.style,style);
 assert.equal(sample.selected,style);
 assert.ok(sample.source.startsWith('https://audio-ssl.itunes.apple.com/'));
 if (style !== 'house') {
  assert.deepEqual(sample.proof, { recordingId:`apple_music:${sample.recordingId}`, style, previewUrl:sample.source });
  assert.equal(sample.bpm, 'BPM não verificado', `Unmeasured ${style} must not display a BPM estimate`);
  assert.equal(sample.bpmRange, '', `Unmeasured ${style} must not store a BPM range`);
 }
 samples.push(sample);
 return sample;
}
try {
 const ana=await login('Ana');
 assert.equal(await ana.locator('#style option').count(), 173 + newRockStyles.length); // blank + existing + new
 await ana.locator('[data-primary-app-tab][data-app-tab-target="discover"]').click();
 const search = await openFilters(ana);
 const group = ana.locator('#swipeStyleGroup');
 await group.selectOption({ label:'Rock / Wave' });
 const groupStyles = await ana.locator('#swipeStyleRail [data-swipe-style]').evaluateAll(buttons=>buttons.map(button=>button.dataset.swipeStyle));
 assert.deepEqual(groupStyles.sort(), [...rockStyleIds].sort());
 await group.selectOption('');
 for(const [style,label] of webRockStyles) {
  const first=await choose(ana,style,label);
  if (newRockStyles.some(([id])=>id===style) && !['alternative_rock','post_punk'].includes(style)) {
   console.log('PLAYED',style,first.artist);
   continue;
  }
  const second=await choose(ana,style,label);
  assert.notEqual(first.recordingId,second.recordingId,'Next recommendation cannot silently repeat a recording');
  assert.notEqual(first.artist,second.artist,'Samples should broaden artist discovery');
  console.log('PLAYED',style,first.artist,'/',second.artist);
 }
 const saved=await ana.evaluate(()=>({style:styleEl.value,key:sessionProfileKey()}));
 await ana.reload({waitUntil:'domcontentloaded'});
 await ana.waitForFunction(expected=>typeof styleEl!=='undefined'&&styleEl?.value===expected && sessionProfileKey(),saved.style,{timeout:30000});
 assert.equal(await ana.evaluate(()=>sessionProfileKey()),saved.key);console.log('CHECK selected-style preference survives reload');
 await openFilters(ana);
 for(const [language, otherElectronic, missingBpm, localizedSearch] of [
  ['en','Other relevant electronic styles','BPM is not supplied for this selection.','psychedelic rock'],
  ['es','Otros estilos electrónicos relevantes','Esta selección no informa el BPM.','rock psicodelico'],
  ['pt','Outros eletrônicos relevantes','BPM não informado nesta seleção.','rock psicodelico']
 ]) {
  await ana.evaluate(lang=>setLanguage(lang),language);
  await ana.locator('#swipeStyleSearch').fill('newwave');await ana.locator('[data-swipe-style=new_wave]').waitFor();
  await ana.locator('#swipeStyleSearch').fill('punkrock');await ana.locator('[data-swipe-style=punk]').waitFor();
  await search.fill(localizedSearch);
  assert.equal(await ana.locator('#swipeStyleRail [data-swipe-style]').first().getAttribute('data-swipe-style'),'psychedelic_rock');
  await search.fill('dark wave');
  const darkWavePill=ana.locator('[data-swipe-style=darkwave]');
  await darkWavePill.waitFor();
  assert.doesNotMatch(await darkWavePill.textContent(),/\d.*BPM/);
  for (const style of ['darkwave','psychedelic_rock']) {
   await ana.evaluate(value=>renderStyleInfoBubble(value,{reveal:true}),style);
   assert.equal(await ana.locator('#styleInfoBpm').textContent(),missingBpm);
  }
  assert.equal(await ana.locator('#style optgroup[data-web-rock-wave]').getAttribute('label'),'Rock / Wave');
  assert.deepEqual(await ana.locator('#style optgroup:not([data-web-rock-wave])').evaluateAll(groups=>groups.map(group=>group.label)),[
   'Psytrance / Trance','Techno','EDM / Festival','House','Drum and Bass / Bass Music','Hard Dance',otherElectronic
  ]);
  assert.equal(await ana.locator('#style option[value=punk]').textContent(),'Punk Rock');
 }
 // Unknown tempo must not be invented or pass a strict BPM request.
 const filters = await ana.evaluate(async styles => {
  for (const style of styles) await hydrateExternalDatasetPackInBackground({style});
  const coverage = styles.map(style => {
   const rows = reviewedStylePlaybackCandidates({style});
   return {
    style, rows:rows.length, strict:reviewedStylePlaybackCandidates({style,bpm:'145-155'}).length,
    exact:rows.every(track=>track.style===style && reviewedCatalogRecording(track)?.style===style),
    unknownTempo:rows.every(track=>!track.bpmExact),
    rejectsSibling:rows.every(track=>styles.filter(sibling=>sibling!==style)
     .every(sibling=>!trackMatchesRequestedSubgenreEvidence(track,{style:sibling}))),
    universe:musicUniverseOfTrack({style})
   };
  });
  const aliases = ['Punk Rock','New Wave','Dark Wave','Rock alternativo','Rock psicodélico','Pós-punk','Rock clássico']
   .map(normalizeDatasetStyle);
  return {coverage,aliases};
 }, rockStyleIds);
 for (const {style,rows,strict,exact,unknownTempo,rejectsSibling,universe} of filters.coverage) {
  assert.ok(rows>=8,style);
  assert.equal(strict,0,style);
  assert.ok(exact && unknownTempo && rejectsSibling,style);
  assert.equal(universe,style==='darkwave'?'electronic':'rock_metal',style);
 }
 assert.ok(await ana.locator('#bpm option[value="145-155"]').isEnabled());
 assert.deepEqual(filters.aliases,['punk','new_wave','darkwave','alternative_rock','psychedelic_rock','post_punk','classic_rock']);
 // Existing electronic options and their catalog remain available.
 const electronic=await ana.evaluate(async()=>{await hydrateExternalDatasetPackInBackground({style:'house'});return {selectable:selectableSwipeStyle('house'),count:catalog.filter(t=>t.style==='house'&&isTrackEligibleForRecommendation(t)).length};});
 assert.equal(electronic.selectable,'house');assert.ok(electronic.count>0);
 await choose(ana,'house','House');console.log('CHECK existing House discovery and original audio');
 const chosen = await choose(ana,'post_punk','Pós-punk');
 const note = `Descoberta Pós-punk: prévia com áudio original. Teste ${Date.now()}.`;
 await ana.locator('#sendTrackToFriendBtn').click();
 await ana.locator('[data-message-action=choose]').first().click();
 await ana.locator('#friendMessageText').fill(note);
 const sendResult = ana.waitForResponse(response => new URL(response.url()).pathname === '/api/friends'
  && response.request().method() === 'POST' && response.request().postDataJSON()?.action === 'send-message');
 await ana.locator('[data-message-form] button[type=submit]').click();
 const sendResponse = await sendResult;
 const sent = await sendResponse.json();
 assert.equal(sendResponse.status(),200,sent.error);
 assert.deepEqual(sent.message?.track,chosen.snapshot);
 await ana.locator('.friend-message-body').filter({hasText:note}).waitFor();
 const bia=await login('Bia');
 await bia.evaluate(()=>setActiveAppTab('profile'));await bia.locator('#profileFriendsBtn').click();await bia.locator('[data-friends-action=messages]').click();await bia.locator('[data-message-action=choose]').first().click();
 const card=bia.locator('.friend-message').filter({hasText:note});await card.waitFor();
 await card.locator('[data-message-action=play]').click();
 await bia.waitForFunction(()=>currentActiveAppTabName()==='discover'&&trackPreview.readyState>=2&&trackPreview.duration>0,null,{timeout:45000});
 assert.equal(await bia.locator('#artistName').textContent(),chosen.artist);assert.equal(await bia.locator('#songTitle').textContent(),chosen.title);
 assert.equal(await bia.evaluate(()=>trackAppleRecordingId(currentRecommendation)),chosen.recordingId,'Friend recipient must keep the same Apple recording');
 assert.equal(await bia.evaluate(()=>currentRecommendation.style),'post_punk');
 assert.equal(await bia.locator('#topSwipeBpmChip').textContent(),'BPM não verificado');
 assert.equal(await bia.evaluate(()=>currentRecommendation.bpm || ''),'');
 assert.equal(await bia.locator('#socialCommentsInput').inputValue(),'');
 console.log('CHECK Post-punk share delivered privately and opened with identical provider recording ID');
 // Capture the Filters panel through the preview shortcut before resizing. This
 // does not depend on the position of the main nav while viewing Friends.
 await ana.locator('#rockWavePreviewFilters').click();
 await search.waitFor({state:'visible'});
 await search.fill('');
 await group.selectOption({label:'Rock / Wave'});
 for(const width of [393,1440]) {
  await ana.setViewportSize({width,height:width===393?852:960});
  const size=await ana.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(size.width<=size.viewport+1,JSON.stringify(size));
  await ana.screenshot({path:`${outputDir}/styles-${width}.png`,fullPage:true});
 }
 const native=await browser.newContext();contexts.push(native);const np=await native.newPage();await np.addInitScript(()=>window.SONIC_SEARCH_APP_STORE_MODE=true);await np.goto(origin+'/?qa=1&lang=pt&recommendation=0');await np.waitForFunction(()=>typeof getAllSelectableStyles==='function'&&getAllSelectableStyles().length>0);
 for (const style of rockStyleIds.filter(id=>id!=='darkwave')) {
  assert.equal(await np.locator(`#style option[value="${style}"]`).count(),0,style);
 }
 assert.equal(await np.locator('#style option[value=darkwave]').count(),1);
 assert.match(await np.evaluate(()=>styleBpmInfoText('darkwave')),/80-130 BPM/);
 assert.deepEqual(errors,[]);
 await fs.writeFile(reportPath,JSON.stringify({passed:true,origin,samples,filters,electronic,checks:['normal searchable style selector','original audio in all twelve styles; distinct recordings and artists in six styles','provider-bound recording proof','preference persistence','PT/EN/ES and correct genre groups','unknown BPM disclosures and strict filters','electronic options/catalog and real House playback preserved','private share with exact Apple recording ID','393 and 1440px layouts','native selector and Dark Wave BPM unchanged'],errors},null,2)+'\n');
 console.log('PASS Rock/Wave discovery, actual provider playback, preferences, filters, sharing and responsive/native isolation.');
} catch(err) {
 for(const [i,p]of pages.entries()) {await p.screenshot({path:`${outputDir}/failure-${i}.png`,fullPage:true}).catch(()=>{});const state=await p.evaluate(()=>({tab:currentActiveAppTabName(),style:styleEl.value,track:currentRecommendation&&{artist:currentRecommendation.artist,title:currentRecommendation.song,style:currentRecommendation.style},reviewed:[...reviewedStyleCatalogs.keys()],counts:Object.fromEntries([...reviewedStyleCatalogs.keys()].map(style=>[style,catalog.filter(t=>t.style===style&&isTrackEligibleForRecommendation(t)).length])),audio:{src:trackPreview.currentSrc,readyState:trackPreview.readyState,error:trackPreview.error?.code},body:document.body.innerText.slice(-3500)})).catch(()=>null);console.log(JSON.stringify({i,state,errors}));}
 throw err;
} finally {await browser.close();}
