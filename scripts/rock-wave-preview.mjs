import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSocialLab, users } from './social-profile-lab.mjs';
const port=Number(process.env.STYLES_PREVIEW_PORT || 8803);
const dataDir=fileURLToPath(new URL('../.vercel/rock-wave-preview/',import.meta.url));
users.caio={id:'33333333-3333-4333-8333-333333333333',email:'caio@example.test',user_metadata:{display_name:'Caio',username:'caio_lab'}};
const lab=await createSocialLab({port,dataDir,friends:true,messages:true,previewStyles:true});
async function api(who,action,data={}) {
 const response=await fetch(lab.origin+'/api/friends',{method:'POST',headers:{Authorization:`Bearer lab-${who}`,'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
 const result=await response.json();if(!result.ok)throw new Error(`Local seed failed: ${action}: ${result.error}`);return result;
}
try {
 const first=!(await lab.db.query('select 1 from profiles where id=$1',[users.ana.id])).rows.length;
 for(const [name,user]of Object.entries(users)) {
  await lab.db.query('insert into auth.users(id) values($1) on conflict do nothing',[user.id]);
  await lab.db.query('insert into profiles(id,username,display_name,profile_public,profile_link_public) values($1,$2,$3,true,true) on conflict do nothing',[user.id,user.user_metadata.username,user.user_metadata.display_name+' (teste)']);
  if(!(await lab.db.query('select 1 from friend_settings where user_id=$1',[user.id])).rows.length)await api(name,'settings',{displayName:user.user_metadata.display_name+' (teste)',username:user.user_metadata.username});
 }
 if(first) {
  const request=await api('ana','request',{userId:users.bia.id,clientRequestId:crypto.randomUUID()});
  await api('bia','respond',{userId:users.ana.id,relationshipId:request.relationshipId,decision:'accept'});
 }
 console.log(`Prévia de estilos: ${lab.origin}/__lab — Ana/Bia/Caio fictícios, banco local, áudio original Apple Music.`);
 console.log('A prévia social continua em http://127.0.0.1:8802/__lab. Nenhum serviço de produção alterado.');
} catch(err) {await lab.close();throw err;}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await lab.close();process.exit(0);});
