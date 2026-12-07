// Full shipped index/app.min + standalone Friends UI, with the real Friends
// handler and migration running in PGlite. Authentication is a local fixture;
// unrelated providers are offline. Never loads .env or contacts real accounts.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestPreviewServer } from './test-preview-server.mjs';
import { createSocialLab, users } from './social-profile-lab.mjs';
const { chromium } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const originalFetch = global.fetch;
const preview = await startTestPreviewServer();
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonic-messages-full-app-'));
users.caio = { id: '33333333-3333-4333-8333-333333333333', email: 'private-c@example.test', user_metadata: { display_name: 'Private OAuth C', picture: 'https://private.test/photo' } };
const lab = await createSocialLab({ port: 0, dataDir, friends: true, messages: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const output = fileURLToPath(new URL('../.vercel/messages-full-app/', import.meta.url));
await fs.mkdir(output, { recursive: true });
const errors = [], calls = [], pages = [];
let loseSendResponse = false;
let selectedRecording = null, mediaMode = 'unavailable', mediaEvidence = null;
const metadataLookups = [];
// Real PCM bytes: browser probes and the main <audio> must decode this tone.
// No application function, readiness property, or media event is replaced.
const sampleRate = 8000, sampleCount = sampleRate * 8;
const audioBytes = Buffer.alloc(44 + sampleCount * 2);
audioBytes.write('RIFF'); audioBytes.writeUInt32LE(audioBytes.length - 8, 4); audioBytes.write('WAVEfmt ', 8);
audioBytes.writeUInt32LE(16, 16); audioBytes.writeUInt16LE(1, 20); audioBytes.writeUInt16LE(1, 22);
audioBytes.writeUInt32LE(sampleRate, 24); audioBytes.writeUInt32LE(sampleRate * 2, 28); audioBytes.writeUInt16LE(2, 32); audioBytes.writeUInt16LE(16, 34);
audioBytes.write('data', 36); audioBytes.writeUInt32LE(sampleCount * 2, 40);
for (let i = 0; i < sampleCount; i++) audioBytes.writeInt16LE(Math.round(Math.sin(i * Math.PI * 2 * 220 / sampleRate) * 500), 44 + i * 2);
const action = (page, name) => page.locator(`#friendsPanel [data-friends-action="${name}"]`).first();
const pane = async (page, name) => { const button = action(page, name); if (await button.isVisible()) await button.click(); };
async function tab(page, name) {
  if (name === 'friends') { await tab(page,'profile'); await page.locator('#profileFriendsBtn').click(); return; }
  const target = page.locator(`#appTabBar [data-app-tab-target=${name}]`);
  const menu = page.locator('#appMenuBtn');
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
  await target.click();
}
async function newPage() {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const page = await context.newPage(); pages.push(page);
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('sonic_search:privacy:analytics:v1', 'no'));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.hostname === 'friends-audio.fixture.test') return route.fulfill({ contentType: 'audio/wav', body: url.pathname === '/ready.wav' ? audioBytes : Buffer.from('Unavailable fixture audio'), headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
    if (url.pathname === '/api/track-metadata') {
      const requested = request.postDataJSON();
      const exact = selectedRecording && requested.artist === selectedRecording.artist && requested.song === selectedRecording.title;
      if (exact) metadataLookups.push({ page: pages.indexOf(page), artist: requested.artist, title: requested.song, mode: mediaMode });
      return route.fulfill({ json: { best: exact ? { artist: requested.artist, song: requested.song, ...(requested.itunesTrackId ? { id: requested.itunesTrackId, source: 'itunes' } : {}), previewUrl: `https://friends-audio.fixture.test/${mediaMode === 'ready' ? 'ready' : 'unavailable'}.wav` } : null } });
    }
    const api = url.pathname.startsWith('/api/');
    const labProtocol = url.origin === lab.origin;
    if (api || labProtocol) {
      const real = labProtocol || ['/api/friends', '/api/social-config', '/api/user-profile', '/api/comments', '/api/access-context'].includes(url.pathname);
      if (!real) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], providers: [] } });
      const headers = request.headers();
      const body = request.postDataBuffer();
      if (url.pathname === '/api/friends') calls.push({ method: request.method(), action: request.method() === 'POST' ? request.postDataJSON().action : url.searchParams.get('action'), account: headers.authorization?.replace('Bearer lab-', '') || 'guest', before: url.searchParams.get('before') });
      const response = await originalFetch(lab.origin + url.pathname + url.search, { method: request.method(), headers: { ...(headers.authorization ? { Authorization: headers.authorization } : {}), ...(headers['content-type'] ? { 'Content-Type': headers['content-type'] } : {}) }, ...(body ? { body } : {}) });
      if (url.pathname === '/api/friends' && request.method() === 'POST' && request.postDataJSON().action === 'send-message' && loseSendResponse) { loseSendResponse = false; await response.arrayBuffer(); return route.fulfill({ status: 503, json: { ok: false, error: 'friends_unavailable' } }); }
      return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'application/json', body: Buffer.from(await response.arrayBuffer()) });
    }
    if (url.origin !== preview.baseUrl) return route.abort();
    return route.continue();
  });
  return page;
}
async function enter(page, suffix = '') {
  await page.goto(`${preview.baseUrl}/?qa=1&lang=pt&recommendation=0&tab=friends${suffix}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#friendsPanel[data-friends-mounted=true]');
  await page.waitForFunction(() => window.SonicReleaseFlags?.friends === true);
  await page.locator('#friendsPanel').waitFor({ state: 'visible' });
}
async function login(page, name) {
  await page.evaluate(session => { socialStoreSession(session); ensureOnlineSocialUserSession(); setActiveAppTab('friends'); }, lab.session(name));
  await page.locator('#friendsName').waitFor();
}
async function setup(page, name) {
  await page.locator('#friendsName').fill(name);
  await page.locator('#friendsPanel [data-friends-form=identity] button[type=submit]').click();
  await page.locator('#friendsPanel .friends-own-identity strong').filter({ hasText: name }).waitFor();
}
const messageAction = (page, name) => page.locator(`[data-message-action="${name}"]`).first();
const send = page => page.locator('[data-message-form] button[type=submit]').click();
try {
  await lab.db.query('insert into auth.users(id) values($1)',[users.caio.id]);
  for (const [account,display] of [['ana','Ana App'],['bia','Bia Pública'],['caio','Caio Privado']]) {
    await lab.db.query('insert into profiles(id,username,display_name,profile_public,profile_link_public) values($1,$2,$3,$4,$4)',[users[account].id,account+'_lab',display,account==='bia']);
  }
  const ana=await newPage();await enter(ana);await login(ana,'ana');await setup(ana,'Ana Sonora');
  const bia=await newPage();await enter(bia);await login(bia,'bia');await setup(bia,'Bia Radar');
  await tab(ana,'profile');await ana.locator('#profileFriendsBtn').click();await pane(ana,'people');
  await ana.locator('#friendsSearch').fill('caio');await ana.locator('[data-friends-form=search] button').click();
  await ana.locator('#friendsSearchResults').getByText('Ninguém disponível corresponde a essa busca.').waitFor();
  await ana.locator('#friendsSearch').fill('bia');await ana.locator('[data-friends-form=search] button').click();
  await action(ana,'request').click();await action(ana,'confirm').click();
  await ana.locator('.friends-feedback').filter({hasText:'Solicitação enviada'}).waitFor();
  await bia.evaluate(()=>friendsController.refresh());await pane(bia,'people');await action(bia,'decline').click();
  await bia.locator('.friends-feedback').filter({hasText:'Pedido recusado'}).waitFor();
  assert.equal((await lab.db.query('select count(*)::int n from friend_edges')).rows[0].n,0);
  await ana.evaluate(()=>friendsController.refresh());
  await ana.locator('[data-friends-form=search] button').click();await action(ana,'request').click();await action(ana,'confirm').click();
  await ana.locator('.friends-feedback').filter({hasText:'Solicitação enviada'}).waitFor();
  await bia.evaluate(()=>friendsController.refresh());await action(bia,'accept').click();
  await bia.locator('.friends-feedback').filter({hasText:'Amizade aceita'}).waitFor();await ana.evaluate(()=>friendsController.refresh());
  console.log('CHECK Profile, public search privacy, decline, new request and acceptance');
  await action(ana,'talk').click();await ana.locator('#friendMessageText').fill('Oi Bia! Uma descoberta só para você.');
  // Commit succeeded but its response was lost: retry must keep the same request ID.
  loseSendResponse=true;await send(ana);
  await ana.locator('.friend-message-feedback').filter({hasText:'Seu rascunho foi preservado'}).waitFor();
  assert.equal(await ana.locator('#friendMessageText').inputValue(),'Oi Bia! Uma descoberta só para você.');
  await send(ana);await ana.locator('.friend-message-body').filter({hasText:'Oi Bia!'}).waitFor();
  assert.equal((await lab.db.query('select count(*)::int n from friend_messages')).rows[0].n,1);
  await action(bia,'talk').click();await bia.locator('.friend-message-body').filter({hasText:'Oi Bia!'}).waitFor();
  await bia.locator('#friendMessageText').fill('Manda a faixa!');await send(bia);
  await bia.locator('.friend-message-body').filter({hasText:'Manda a faixa!'}).waitFor();
  await messageAction(ana,'refresh').click();await ana.locator('.friend-message-body').filter({hasText:'Manda a faixa!'}).waitFor();
  console.log('CHECK private text, reply, persisted delivery and lost-response retry without duplication');
  selectedRecording=await ana.evaluate(()=>{
    const track=pickInstantOpeningTrack()?.track;if(!track)throw new Error('No catalog fixture');
    restoreRecommendationSurfaceSnapshot({track,prefs:{style:track.style},discovery:null},{restartPreview:false});setActiveAppTab('discover');
    return {artist:track.artist,title:track.song};
  });
  await ana.locator('#sendTrackToFriendBtn').click();
  await ana.locator('.friend-message-people').getByText('Enviar esta faixa para',{exact:true}).waitFor();
  assert.equal((await lab.db.query('select count(*)::int n from friend_messages')).rows[0].n,2,'Selecting a track cannot send it automatically');
  await messageAction(ana,'choose').click();
  assert.ok((await ana.locator('[data-message-form] .friend-message-track').innerText()).includes(selectedRecording.title));
  await ana.locator('#friendMessageText').fill('Esta é a gravação que descobri.');
  await tab(ana,'profile');await ana.locator('#profileFriendsBtn').click();
  assert.equal(await ana.locator('#friendMessageText').inputValue(),'Esta é a gravação que descobri.','Navigation preserves the private draft');
  await send(ana);await ana.locator('.friend-message-body').filter({hasText:'Esta é a gravação'}).waitFor();
  const stored=(await lab.db.query('select * from friend_messages where track is not null')).rows[0];
  assert.equal(stored.track.title,selectedRecording.title);assert.ok(stored.track.catalogId);
  assert.equal((await lab.db.query('select count(*)::int n from friend_posts')).rows[0].n,0,'Direct messages do not publish to the friends feed');
  await messageAction(bia,'refresh').click();await bia.locator('.friend-message-body').filter({hasText:'Esta é a gravação'}).waitFor();
  const before=await bia.evaluate(()=>({current:currentRecommendation&&recommendationTrackKey(currentRecommendation),seen:[...seenTrackKeysMemory]}));
  await messageAction(bia,'play').click();
  await bia.locator('.friend-message-feedback').filter({hasText:'Não foi possível abrir esta gravação'}).waitFor({timeout:25000});
  assert.deepEqual(await bia.evaluate(()=>({current:currentRecommendation&&recommendationTrackKey(currentRecommendation),seen:[...seenTrackKeysMemory]})),before);
  mediaMode='ready';await messageAction(bia,'play').click();
  await bia.waitForFunction(()=>currentActiveAppTabName()==='discover' && trackPreview.readyState>=2 && trackPreview.duration>0,null,{timeout:25000});
  assert.equal(await bia.locator('#artistName').textContent(),selectedRecording.artist);assert.equal(await bia.locator('#songTitle').textContent(),selectedRecording.title);
  if(await bia.evaluate(()=>trackPreview.paused))await bia.locator('#previewPlayBtn').click();
  await bia.waitForFunction(()=>!trackPreview.paused && trackPreview.currentTime>0.2,null,{timeout:10000});
  mediaEvidence=await bia.evaluate(()=>({readyState:trackPreview.readyState,duration:trackPreview.duration,currentTime:trackPreview.currentTime,source:trackPreview.currentSrc}));
  assert.ok(calls.filter(c=>c.action==='message'&&c.account==='bia').length>=2,'Opening always re-authorizes the private recording');
  assert.equal(await bia.locator('#socialCommentsInput').inputValue(),'');
  for(const selector of ['#previewPanel','#resultPanel','#socialCommentsCard'])assert.ok(!(await bia.locator(selector).innerText()).includes('Esta é a gravação que descobri.'));
  await bia.locator('#friendsPlaybackBackBtn').click();await bia.locator('#friendMessageText').waitFor();
  console.log('CHECK Discover → friend picker → private exact recording → actual player audio; safe unavailable fallback');
  const caio=await newPage();await enter(caio);await login(caio,'caio');await setup(caio,'Caio Reservado');await pane(caio,'messages');
  assert.equal(await caio.locator('.friend-message-body').count(),0);
  const denied=await caio.evaluate(async ids=>{try{await requestFriendsApi({action:'message',...ids});return null;}catch(err){return err.code;}},{relationshipId:stored.relationship_id,messageId:stored.id});
  assert.equal(denied,'conversation_not_found');
  for(const width of [375,1440]) {
    await bia.setViewportSize({width,height:width===375?812:960});await bia.locator('#friendsPanel').scrollIntoViewIfNeeded();
    const size=await bia.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,panel:document.getElementById('friendsPanel').getBoundingClientRect().width,scroll:document.getElementById('friendsPanel').scrollWidth}));
    assert.ok(size.width<=size.viewport+1 && size.scroll<=Math.ceil(size.panel)+1,JSON.stringify(size));
    await bia.screenshot({path:path.join(output,`messages-${width}.png`),fullPage:true});
  }

  const relationshipId = stored.relationship_id;
  const olderMessage = (await lab.db.query('select id from friend_messages order by sequence limit 1')).rows[0];
  await lab.db.query(`insert into friend_messages(relationship_id,sender_id,client_request_id,request_fingerprint,body)
    select $1,$2,gen_random_uuid(),'fixture','Mensagem paginada ' || n from generate_series(1,54) n`, [relationshipId,users.ana.id]);
  await messageAction(bia,'refresh').click();
  await bia.locator('.friend-message-body').getByText('Mensagem paginada 54',{exact:true}).waitFor();
  const log = bia.locator('.friend-message-log');
  assert.equal(await log.locator('.friend-message').count(),50);
  await log.evaluate(log => { log.scrollTop = 0; });
  const firstRecent = log.locator(`[data-message-id="${await log.locator('.friend-message').first().getAttribute('data-message-id')}"]`).first();
  const getOffset = row => row.getBoundingClientRect().top - row.parentElement.getBoundingClientRect().top;
  const firstRecentOffset = await firstRecent.evaluate(getOffset);
  await messageAction(bia,'older').click();
  await log.getByText('Oi Bia! Uma descoberta só para você.',{exact:true}).waitFor();
  assert.equal(await log.locator('.friend-message').count(),57);
  const afterPagingOffset = await firstRecent.evaluate(getOffset);
  assert.ok(Math.abs(afterPagingOffset-firstRecentOffset)<=1,`Opening older messages moved the visible row from ${firstRecentOffset}px to ${afterPagingOffset}px`);

  await ana.evaluate(async ({relationshipId,messageId}) => {
    await requestFriendsApi({action:'delete-message',method:'POST',relationshipId,messageId});
    await requestFriendsApi({action:'send-message',method:'POST',relationshipId,clientRequestId:crypto.randomUUID(),text:'Nova mensagem após abrir o histórico'});
  }, {relationshipId,messageId:olderMessage.id});
  await messageAction(bia,'refresh').click();
  await log.getByText('Nova mensagem após abrir o histórico',{exact:true}).waitFor();
  await log.locator(`[data-message-id="${olderMessage.id}"]`).getByText('Mensagem removida',{exact:true}).waitFor();
  assert.equal(await log.locator('.friend-message').count(),58);
  const afterRefreshOffset = await firstRecent.evaluate(getOffset);
  assert.ok(Math.abs(afterRefreshOffset-firstRecentOffset)<=1,`Refreshing moved the visible row from ${firstRecentOffset}px to ${afterRefreshOffset}px`);
  await bia.locator('#friendMessageText').fill('Resposta depois de paginar');
  const callsBeforeReply = calls.length;
  await send(bia);
  await log.getByText('Resposta depois de paginar',{exact:true}).waitFor();
  assert.equal(await log.locator('.friend-message').count(),59,'Sending preserves the loaded history');
  const replyReads = calls.slice(callsBeforeReply).filter(call=>call.account==='bia' && call.action==='conversation');
  assert.ok(replyReads.length && replyReads.every(call=>!call.before),'Sending refreshes the newest page without re-fetching older pages');

  await lab.db.query(`insert into friend_messages(relationship_id,sender_id,client_request_id,request_fingerprint,body)
    select $1,$2,gen_random_uuid(),'fixture','Mensagem em sequência ' || n from generate_series(1,53) n`, [relationshipId,users.ana.id]);
  await bia.locator('#friendMessageText').fill('Resposta a mais de cinquenta mensagens');
  await send(bia);
  await log.getByText('Resposta a mais de cinquenta mensagens',{exact:true}).waitFor();
  assert.equal(await log.locator('.friend-message').count(),113,'Catch-up bridges the gap when a burst exceeds one page');
  const ownOldMessage = log.locator('.friend-message').filter({hasText:'Resposta depois de paginar'});
  const ownOldId = await ownOldMessage.getAttribute('data-message-id');
  bia.once('dialog', dialog => dialog.accept());
  await ownOldMessage.locator('[data-message-action=delete]').click();
  await log.locator(`li[data-message-id="${ownOldId}"]`).getByText('Mensagem removida',{exact:true}).waitFor();
  assert.equal(await log.locator('.friend-message').count(),113,'Deleting a historical message updates its row in place');
  console.log('CHECK older pages and scroll position survive refresh and send, including older deletions');

  await bia.locator('#friendMessageText').fill('Rascunho privado da Bia');
  await bia.evaluate(session=>{socialStoreSession(session);ensureOnlineSocialUserSession();window.dispatchEvent(new Event('sonic:online-session-changed'));},lab.session('caio'));
  await bia.locator('.friends-own-identity strong').filter({hasText:'Caio Reservado'}).waitFor();await pane(bia,'messages');
  assert.ok(!(await bia.locator('#friendsPanel').innerText()).includes('Oi Bia!'));
  assert.equal(await bia.locator('#friendMessageText').count(),0,'Account switch clears conversation and draft');
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(output,'report.json'),JSON.stringify({passed:true,checks:['Profile search, decline, accept','text and replies','lost response retry idempotency','explicit recipient and track selection','draft continuity','exact playback with decoded fixture WAV','unavailable audio preserves discovery','no private text in public comments','third-party denied','older pages survive refresh and send','account switch clears private state','375 and 1440px no overflow'],mediaEvidence,calls,errors},null,2));
  console.log('PASS full app private conversations, requests, sending discovered music, exact player path, access denial, retry and responsive/account isolation.');
} catch(error) {
  const diagnostics=[];
  for(const [index,page]of pages.entries()) {
    diagnostics.push({index,text:await page.locator('#friendsPanel').innerText().catch(()=>''),state:await page.evaluate(()=>({tab:currentActiveAppTabName(),flags:window.SonicReleaseFlags})).catch(()=>null)});
    await page.screenshot({path:path.join(output,`failure-${index}.png`)}).catch(()=>{});
  }
  await fs.writeFile(path.join(output,'failure.json'),JSON.stringify({error:error.message,diagnostics,calls,errors},null,2));throw error;
} finally {await browser.close();await lab.close();await preview.stop();delete users.caio;await fs.rm(dataDir,{recursive:true,force:true});}
