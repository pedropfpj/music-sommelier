// Smoke-test the self-contained preview with real OAuth callback UI and no routes/mocks.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const origin=process.env.MESSAGE_PREVIEW_URL || 'http://127.0.0.1:8802';
const browser=await chromium.launch({headless:true,executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const pages=[],errors=[];
try {
  for(const name of ['Ana','Bia']) {
    const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
    const page=await context.newPage();pages.push(page);page.setDefaultTimeout(15000);page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin+'/__lab');await page.getByRole('link',{name:'Entrar como '+name,exact:true}).click();
    await page.waitForFunction(()=>typeof friendsController!=='undefined' && friendsController && socialState.session?.user?.id);
    await page.locator('#tasteCalibrationSkipBtn').waitFor({timeout:3000}).then(()=>page.locator('#tasteCalibrationSkipBtn').click()).catch(()=>{});
    await page.locator('#appContent').waitFor({state:'visible'});
    await page.locator('#messagePreviewFriends').click();await page.locator('[data-message-action=choose]').first().click();
    await page.locator('#friendMessageText').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await page.evaluate(()=>normalizePreviewUrl(location.origin+'/__lab-tone.wav')),origin+'/__lab-tone.wav');
    assert.equal(await page.evaluate(()=>normalizePreviewUrl('http://music.example.test/track.mp3')),'https://music.example.test/track.mp3');
  }
  const [ana,bia]=pages;
  await ana.locator('#messagePreviewTrack').click();await ana.locator('#sendTrackToFriendBtn').click();
  await ana.locator('[data-message-action=choose]').first().click();
  await ana.locator('#friendMessageText').fill('Prévia local: faixa enviada e recebida.');
  await ana.locator('[data-message-form] button[type=submit]').click();await ana.locator('.friend-message-body').getByText('Prévia local: faixa enviada e recebida.',{exact:true}).first().waitFor();
  await bia.locator('[data-message-action=refresh]').click();
  await bia.locator('.friend-message-body').getByText('Prévia local: faixa enviada e recebida.',{exact:true}).first().waitFor();
  await bia.locator('[data-message-action=play]').last().click();
  await bia.waitForFunction(()=>currentActiveAppTabName()==='discover' && trackPreview.readyState>=2 && trackPreview.duration>0,null,{timeout:30000});
  assert.equal(await bia.locator('#artistName').textContent(),'Sonic Lab');assert.equal(await bia.locator('#songTitle').textContent(),'Sinal de teste (Live)');
  if(await bia.evaluate(()=>trackPreview.paused))await bia.locator('#previewPlayBtn').click();
  await bia.waitForFunction(()=>!trackPreview.paused && trackPreview.currentTime>0.2);
  const audio=await bia.evaluate(()=>({source:trackPreview.currentSrc,time:trackPreview.currentTime,duration:trackPreview.duration}));
  assert.ok(audio.source.startsWith(origin));assert.deepEqual(errors,[]);
  await fs.writeFile('.vercel/messages-preview-smoke.json',JSON.stringify({passed:true,origin,auth:'simulated Auth via actual browser callback',transport:'real HTTP APIs and persistent PGlite; no browser interception',audio,errors},null,2));
  console.log('PASS usable local preview: browser login Ana/Bia, private delivery and decoded local audio, no intercepted application requests.');
} catch(err) {
  for(const [i,p]of pages.entries()){await p.screenshot({path:`.vercel/preview-failure-${i}.png`,fullPage:true});console.log(await p.locator('body').innerText());}
  throw err;
} finally {await browser.close();}
