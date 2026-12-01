import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createSocialLab, users } from './social-profile-lab.mjs';
const fetchReal = global.fetch;
users.caio = { id: '33333333-3333-4333-8333-333333333333', email: 'caio@example.test', user_metadata: {} };
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(),'sonic-messages-test-'));
let lab = await createSocialLab({ port: 0, dataDir, friends: true, messages: true });
async function call(who, action, data={}, method='POST') {
 const url = new URL('/api/friends',lab.origin);
 if(method==='GET') for(const [k,v] of Object.entries({action,...data})) url.searchParams.set(k,v);
 const res = await fetchReal(url,{method,headers:{Authorization:`Bearer lab-${who}`,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify({action,...data})}:{})});
 return { status:res.status, ...await res.json() };
}
const rid=()=>crypto.randomUUID();
async function connect(a,b) {
 const requested = await call(a,'request',{userId:users[b].id,clientRequestId:rid()});
 const accepted = await call(b,'respond',{userId:users[a].id,relationshipId:requested.relationshipId,decision:'accept'});
 assert.equal(accepted.relationship,'accepted'); return accepted.relationshipId;
}
try {
 await lab.db.query('insert into auth.users(id) values($1) on conflict do nothing',[users.caio.id]);
 for(const name of ['ana','bia','caio']) {
  await lab.db.query('insert into profiles(id,username,display_name,profile_public,profile_link_public) values($1,$2,$3,true,true)',[users[name].id,name+'_test',name]);
  assert.equal((await call(name,'settings',{displayName:name,username:name+'_test'})).ok,true);
 }
 const pending=await call('ana','request',{userId:users.bia.id,clientRequestId:rid()});
 assert.equal((await call('ana','send-message',{relationshipId:pending.relationshipId,clientRequestId:rid(),text:'Too soon'})).status,404);
 const crossed=await call('bia','request',{userId:users.ana.id,clientRequestId:rid()});
 assert.equal(crossed.relationship,'incoming');
 assert.equal((await call('bia','respond',{userId:users.ana.id,relationshipId:pending.relationshipId,decision:'accept'})).relationship,'accepted');
 const relationshipId=pending.relationshipId;
 const payload={relationshipId,clientRequestId:rid(),text:'Escute esta versão, ao vivo!',track:{artist:'Sonic Lab',title:'Night Signal (Live)',style:'house',catalogId:'lab-exact-live',url:'https://www.youtube.com/watch?v=abcdefghijk'},senderId:users.caio.id};
 const retries=await Promise.all([call('ana','send-message',payload),call('ana','send-message',payload)]);
 assert.equal(retries[0].ok,true,JSON.stringify(retries[0])); assert.equal(retries[0].message.id,retries[1].message.id);
 const messageId=retries[0].message.id;
 assert.equal((await lab.db.query('select count(*)::int n from friend_messages')).rows[0].n,1);
 assert.equal((await lab.db.query('select sender_id from friend_messages')).rows[0].sender_id,users.ana.id);
 assert.equal((await call('ana','send-message',{...payload,text:'Changed'})).status,409);
 for(const who of ['caio','invalid']) {
  const status=who==='caio'?404:401;
  for(const action of ['conversation','message']) assert.equal((await call(who,action,{relationshipId,messageId},'GET')).status,status);
  for(const action of ['send-message','delete-message','report-message']) assert.equal((await call(who,action,{...payload,messageId})).status,status);
 }
 let read=await call('bia','conversation',{relationshipId},'GET');
 assert.equal(read.messages[0].text,payload.text); assert.equal(read.messages[0].mine,false);
 assert.deepEqual(read.messages[0].track,payload.track);
 assert.equal((await call('bia','delete-message',{relationshipId,messageId})).status,404);
 assert.equal((await call('bia','report-message',{relationshipId,messageId})).ok,true);
 assert.equal((await call('ana','send-message',{relationshipId,clientRequestId:rid(),text:'Eu vou te matar'})).status,400);
 assert.equal((await call('ana','send-message',{relationshipId,clientRequestId:rid(),text:'a'.repeat(2001)})).status,400);
 assert.equal((await call('ana','send-message',{relationshipId,clientRequestId:rid(),track:{...payload.track,url:'https://attacker.test'}})).status,400);
 assert.equal((await call('ana','delete-message',{relationshipId,messageId})).ok,true);
 assert.equal((await call('ana','send-message',payload)).message.deleted,true,'Retry cannot resurrect a deleted message');
 assert.equal((await call('bia','message',{relationshipId,messageId},'GET')).status,404);
 // Exercise pagination beyond a single page, with no duplicate/skipped messages.
 for(let n=0;n<55;n++) assert.equal((await call('bia','send-message',{relationshipId,clientRequestId:rid(),text:`Mensagem ${n}`})).ok,true);
 read=await call('ana','conversation',{relationshipId},'GET');
 assert.equal(read.messages.length,50); assert.ok(read.nextCursor);
 const older=await call('ana','conversation',{relationshipId,before:read.nextCursor},'GET');
 assert.equal(older.messages.length,6); assert.equal(new Set([...read.messages,...older.messages].map(m=>m.id)).size,56);
 await lab.close(); lab=await createSocialLab({port:0,dataDir,friends:true,messages:true});
 assert.equal((await call('ana','conversation',{relationshipId},'GET')).messages.length,50,'Messages survive restart and idempotent migrations');
 const otherRelation=await connect('ana','caio');
 assert.equal((await call('caio','message',{relationshipId:otherRelation,messageId},'GET')).status,404,'A second friend cannot read the first conversation');
 // Existing removal and block hooks revoke conversation access, including old IDs.
 assert.equal((await call('ana','remove',{userId:users.bia.id,relationshipId})).ok,true);
 assert.equal((await call('bia','conversation',{relationshipId},'GET')).status,404);
 const replacement=await connect('ana','bia');
 assert.equal((await call('bia','conversation',{relationshipId:replacement},'GET')).messages.length,0,'Re-adding cannot resurrect an old conversation');
 assert.equal((await call('ana','send-message',payload)).status,404,'Stale relationship ID cannot write into the new friendship');
 await call('ana','send-message',{relationshipId:replacement,clientRequestId:rid(),text:'Before block'});
 const { createRequire }=await import('node:module');const require=createRequire(import.meta.url);
 await require('../lib/api/_ugc-safety.js').setBlockedUser({supabaseUrl:lab.origin,serviceKey:'lab-service'},users.bia.id,users.ana.id,true);
 assert.equal((await call('ana','conversation',{relationshipId:replacement},'GET')).status,404);
 assert.equal((await call('bia','send-message',{relationshipId:replacement,clientRequestId:rid(),text:'After block'})).status,404);
 for(const role of ['anon','authenticated']) {
  await lab.db.exec(`set role ${role}`);
  await assert.rejects(lab.db.query('select * from friend_messages'),/permission denied/);
  await assert.rejects(lab.db.query("select sonic_friend_messages($1,'conversation',$2,'{}')",[users.ana.id,otherRelation]),/permission denied/);
  await lab.db.exec('reset role');
 }
 await lab.db.exec('grant all on friend_messages to authenticated; create policy stale_allow on friend_messages for all to authenticated using(true) with check(true); set role authenticated');
 assert.equal((await lab.db.query('select * from friend_messages')).rows.length,0);
 await lab.db.exec('reset role');
 console.log('Private messages passed: real handlers/PostgreSQL, accepted-only access, outsiders/forged authors denied, exact track DTO, concurrent retries, moderation, pagination, persistence, deletion, removal/block revocation and RLS/RPC denial.');
} finally { await lab.close(); await fs.rm(dataDir,{recursive:true,force:true}); }
