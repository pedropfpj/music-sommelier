import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSocialLab, users } from './social-profile-lab.mjs';
import { previewTrack } from './friend-messages-preview-fixtures.mjs';
// Read the local-only port before the lab removes inherited service settings.
const port=Number(process.env.SOCIAL_LAB_PORT || 8802);
const dataDir=fileURLToPath(new URL('../.vercel/friend-messages-preview/',import.meta.url));
users.caio={id:'33333333-3333-4333-8333-333333333333',email:'caio@example.test',user_metadata:{display_name:'Caio',username:'caio_lab'}};
const lab=await createSocialLab({port,dataDir,friends:true,messages:true,previewMessages:true});
async function api(who,action,data={}) {
 const response=await fetch(lab.origin+'/api/friends',{method:'POST',headers:{Authorization:`Bearer lab-${who}`,'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
 const result=await response.json();if(!result.ok)throw new Error(`Local seed failed: ${action}: ${result.error}`);return result;
}
try {
  const first=!(await lab.db.query('select 1 from profiles where id=$1',[users.ana.id])).rows.length;
  for(const [name,user]of Object.entries(users)) {
    await lab.db.query('insert into auth.users(id) values($1) on conflict do nothing',[user.id]);
    await lab.db.query('insert into profiles(id,username,display_name,profile_public,profile_link_public) values($1,$2,$3,true,true) on conflict do nothing',[user.id,user.user_metadata.username,user.user_metadata.display_name+' (teste)']);
    if(!(await lab.db.query('select 1 from friend_settings where user_id=$1',[user.id])).rows.length) await api(name,'settings',{displayName:user.user_metadata.display_name+' (teste)',username:user.user_metadata.username});
  }
  if(first) {
    const requested=await api('ana','request',{userId:users.bia.id,clientRequestId:crypto.randomUUID()});
    const accepted=await api('bia','respond',{userId:users.ana.id,relationshipId:requested.relationshipId,decision:'accept'});
    await api('ana','send-message',{relationshipId:accepted.relationshipId,clientRequestId:crypto.randomUUID(),text:'Oi Bia! Este cartão abre a faixa de teste no player.',track:previewTrack});
    await api('bia','send-message',{relationshipId:accepted.relationshipId,clientRequestId:crypto.randomUUID(),text:'Recebi! Podemos testar a conversa por aqui.'});
  }
  console.log(`Prévia local de mensagens: ${lab.origin}/__lab`);
  console.log('Ana e Bia começam amigas; Caio serve para testar pedidos. Use outra janela privada para conversar entre duas contas. Auth/Storage e áudio são simulados; APIs e PostgreSQL são reais. Nenhum acesso à produção.');
  console.log(`Dados persistentes de teste: ${path.relative(process.cwd(),dataDir)}`);
} catch(error) { await lab.close();throw error; }
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await lab.close();process.exit(0);});
