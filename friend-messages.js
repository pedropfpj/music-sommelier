(function installFriendMessages(scope) {
  'use strict';
  const words = {
    pt: { title:'Conversas', hint:'Só você e o amigo escolhido podem ler esta conversa.', choose:'Escolha um amigo', empty:'Uma conversa pode começar com uma descoberta.', noFriends:'Adicione ou aceite um amigo para conversar.', people:'Encontrar pessoas', send:'Enviar mensagem', text:'Sua mensagem', placeholder:'Escreva para este amigo…', track:'Faixa escolhida', removeTrack:'Retirar faixa', older:'Mensagens anteriores', refresh:'Atualizar conversa', loading:'Carregando conversa…', sent:'Mensagem enviada.', sending:'Enviando…', failed:'Não foi possível concluir. Seu rascunho foi preservado; tente novamente.', lost:'Esta conversa não está disponível. Confira sua lista de amigos.', retry:'Tentar novamente', deleted:'Mensagem removida', delete:'Remover minha mensagem', report:'Denunciar mensagem', reported:'Denúncia enviada.', block:'Bloquear pessoa', play:'Ouvir esta faixa', source:'Fonte da faixa', unavailable:'Não foi possível abrir esta gravação. Use a fonte original ou tente novamente.', opening:'Abrindo a faixa…', private:'Conversa individual', you:'Você', with:'Conversa com', attach:'Enviar esta faixa para', invalid:'Escreva uma mensagem de até 2.000 caracteres ou escolha uma faixa.', confirmDelete:'Remover esta mensagem para vocês dois?', noMessages:'Ainda não há mensagens. Diga oi ou envie uma faixa.', limit:'Limite de ações atingido. Tente mais tarde.', setup:'Mensagens ainda não estão disponíveis neste ambiente.' },
    en: { title:'Conversations', hint:'Only you and the chosen friend can read this conversation.', choose:'Choose a friend', empty:'A conversation can start with a discovery.', noFriends:'Add or accept a friend to start talking.', people:'Find people', send:'Send message', text:'Your message', placeholder:'Write to this friend…', track:'Selected track', removeTrack:'Remove track', older:'Earlier messages', refresh:'Refresh conversation', loading:'Loading conversation…', sent:'Message sent.', sending:'Sending…', failed:'Could not finish. Your draft was kept; try again.', lost:'This conversation is unavailable. Check your friends list.', retry:'Try again', deleted:'Message removed', delete:'Remove my message', report:'Report message', reported:'Report sent.', block:'Block person', play:'Listen to this track', source:'Track source', unavailable:'Could not open this recording. Use its original source or try again.', opening:'Opening track…', private:'Individual conversation', you:'You', with:'Conversation with', attach:'Send this track to', invalid:'Write a message up to 2,000 characters or select a track.', confirmDelete:'Remove this message for both of you?', noMessages:'No messages yet. Say hello or send a track.', limit:'Action limit reached. Try again later.', setup:'Messages are not available in this environment yet.' },
    es: { title:'Conversaciones', hint:'Solo tú y el amigo elegido pueden leer esta conversación.', choose:'Elige un amigo', empty:'Una conversación puede empezar con un descubrimiento.', noFriends:'Añade o acepta a un amigo para conversar.', people:'Encontrar personas', send:'Enviar mensaje', text:'Tu mensaje', placeholder:'Escribe a este amigo…', track:'Pista elegida', removeTrack:'Quitar pista', older:'Mensajes anteriores', refresh:'Actualizar conversación', loading:'Cargando conversación…', sent:'Mensaje enviado.', sending:'Enviando…', failed:'No se pudo completar. Conservamos tu borrador; inténtalo de nuevo.', lost:'Esta conversación no está disponible. Revisa tus amigos.', retry:'Reintentar', deleted:'Mensaje eliminado', delete:'Eliminar mi mensaje', report:'Denunciar mensaje', reported:'Denuncia enviada.', block:'Bloquear persona', play:'Escuchar esta pista', source:'Fuente de la pista', unavailable:'No se pudo abrir esta grabación. Usa la fuente original o reintenta.', opening:'Abriendo pista…', private:'Conversación individual', you:'Tú', with:'Conversación con', attach:'Enviar esta pista a', invalid:'Escribe hasta 2.000 caracteres o elige una pista.', confirmDelete:'¿Eliminar este mensaje para ambos?', noMessages:'Aún no hay mensajes. Saluda o envía una pista.', limit:'Límite de acciones alcanzado. Inténtalo más tarde.', setup:'Los mensajes aún no están disponibles en este entorno.' }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function mount(root, adapter) {
    let account = '', generation = 0, requestSequence = 0, people = [], peer = null, messages = [], cursor = null, historyBoundary = null, drafts = new Map(), pendingTrack = null;
    let loading = false, sending = false, error = '', status = '', destroyed = false, opening = '';
    const t = () => words[adapter.getLanguage?.()] || words.pt;
    const key = () => adapter.getSessionKey?.() || '';
    const valid = (a,g,r) => !destroyed && a === account && a === key() && g === generation && r === peer?.relationshipId;
    const draft = () => { const id=peer?.relationshipId; if (!drafts.has(id)) drafts.set(id,{text:'',track:null,requestId:''}); return drafts.get(id); };
    const textError = err => ['conversation_not_found','message_not_found','login_required','session_changed'].includes(err?.code) ? t().lost : err?.code === 'friends_setup_required' ? t().setup : /limit/.test(err?.code || '') ? t().limit : err?.code === 'invalid_message' ? t().invalid : t().failed;
    function clearHistory() { messages=[]; cursor=null; historyBoundary=null; }
    function reset() { account=key(); generation++; requestSequence++; people=[]; peer=null; clearHistory(); drafts.clear(); pendingTrack=null; loading=false; sending=false; opening=''; error=''; status=''; render(); }
    async function api(action,data={},method='GET') { const res=await adapter.request({action,method,...data}); if (!res?.ok) throw Object.assign(new Error('messages_failed'),{code:res?.error}); return res; }
    async function load(mode='latest') {
      if (account!==key()) { reset(); return; }
      const older = mode==='older';
      if (!peer || !account || (older && !cursor)) return;
      const a=account,g=generation,r=peer.relationshipId, seq=++requestSequence;
      const current = () => valid(a,g,r) && seq===requestSequence;
      const retainHistory = mode==='latest' && historyBoundary!==null;
      const refreshBoundary = mode==='history' ? historyBoundary : retainHistory ? messages.at(-1)?.sequence : null;
      let before = older ? cursor : null;
      loading=true; error=''; render();
      try {
        const rows = [];
        let nextCursor, person;
        // Explicit refresh revalidates the opened range. Polling and sending
        // fetch only the latest page unless enough new messages leave a gap.
        do {
          const res = await api('conversation',{relationshipId:r,...(before?{before}:{})});
          if (!current()) return;
          rows.push(...res.messages);
          nextCursor = res.nextCursor || null;
          person = res.person;
          if (!refreshBoundary || !nextCursor || BigInt(nextCursor) <= BigInt(refreshBoundary)) break;
          before = nextCursor;
        } while (true);

        const visible = historyBoundary && !older ? rows.filter(row => BigInt(row.sequence) >= BigInt(historyBoundary)) : rows;
        if (visible.length < rows.length) nextCursor = visible.at(-1)?.sequence || null;
        if (older) {
          if (rows.length) historyBoundary = rows.at(-1).sequence;
          messages = [...visible.reverse(), ...messages];
        } else if (retainHistory && visible.length) {
          const oldestFresh = BigInt(visible.at(-1).sequence);
          messages = [...messages.filter(row => BigInt(row.sequence) < oldestFresh), ...visible.reverse()];
        } else {
          messages = visible.reverse();
        }
        if (!retainHistory) cursor = nextCursor;
        peer = {...peer,...person,relationshipId:r};
      } catch(err) {
        if (!current()) return;
        error=textError(err);
        if (['conversation_not_found','message_not_found','login_required','session_changed'].includes(err.code)) { drafts.delete(r); peer=null; clearHistory(); void adapter.onAccessRevoked?.(); }
      } finally { if (a===account && g===generation && seq===requestSequence) { loading=false; render(older); } }
    }
    function choose(id) {
      if (sending || account!==key()) return;
      const next=people.find(p=>p.relationshipId===id); if (!next) return;
      peer=next; generation++; requestSequence++; clearHistory(); error=''; status=''; opening='';
      if (pendingTrack) { draft().track=pendingTrack; draft().requestId=''; pendingTrack=null; }
      render(); void load();
    }
    async function send() {
      if (sending || loading || !peer || !account || account!==key()) return;
      const d=draft(), text=d.text.trim();
      if ((!text && !d.track) || text.length>2000) { error=t().invalid; render(); return; }
      d.requestId ||= scope.crypto.randomUUID();
      const a=account,g=generation,r=peer.relationshipId;
      sending=true; error=''; status=''; render();
      try {
        await api('send-message',{relationshipId:r,clientRequestId:d.requestId,text,...(d.track?{track:d.track}:{})},'POST');
        if (!valid(a,g,r)) return;
        drafts.set(r,{text:'',track:null,requestId:''}); status=t().sent;
        await load();
      } catch(err) { if(valid(a,g,r)) { error=textError(err); if(err.code==='conversation_not_found') { drafts.delete(r); peer=null; clearHistory(); void adapter.onAccessRevoked?.(); } } }
      finally { if(a===account && g===generation) { sending=false; render(); } }
    }
    function trackCard(track, id='') {
      let url=''; try { const u=new URL(track.url); if(u.protocol==='https:' && !u.username && !u.password) url=u.href; } catch(_) {}
      return `<div class="friend-message-track"><span>${esc(t().track)}</span><strong>${esc(track.title || track.song)}</strong><p>${esc(track.artist)}</p>${id?`<button type="button" data-message-action="play" data-message-id="${esc(id)}" class="friends-button primary" ${opening?'disabled':''}>${esc(opening===id?t().opening:t().play)}</button>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="friends-source">${esc(t().source)}</a>`:''}`:''}</div>`;
    }
    function render(keepPosition=false) {
      if(destroyed) return;
      const active=root.contains(document.activeElement)?document.activeElement:null;
      const selection=active?.id==='friendMessageText'?[active.selectionStart,active.selectionEnd]:null;
      const scroll=root.querySelector('.friend-message-log'); const scrollTop=scroll?.scrollTop || 0;
      const bottom=!scroll || scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<50;
      const scrollTopEdge = scroll?.getBoundingClientRect().top || 0;
      const anchor = (keepPosition || !bottom) && scroll && Array.from(scroll.children)
        .find(row => row.dataset.messageId && row.getBoundingClientRect().bottom > scrollTopEdge);
      const anchorOffset = anchor ? anchor.getBoundingClientRect().top - scrollTopEdge : 0;
      const d=peer?draft():null;
      root.className='friend-messages';
      root.innerHTML=`<div class="friend-messages-layout"><aside class="friend-message-people"><p class="friends-eyebrow">${esc(t().private)}</p><h4>${esc(pendingTrack?t().attach:t().choose)}</h4>${pendingTrack?trackCard(pendingTrack):''}${people.length?`<ul>${people.map(p=>`<li><button class="friend-message-person" type="button" data-message-action="choose" data-relationship-id="${esc(p.relationshipId)}" aria-pressed="${peer?.relationshipId===p.relationshipId}" ${sending?'disabled':''}><span class="friends-avatar" aria-hidden="true">${esc(Array.from(p.displayName || 'S')[0])}</span><span><strong>${esc(p.displayName)}</strong>${p.username?`<small>@${esc(p.username)}</small>`:''}</span></button></li>`).join('')}</ul>`:`<p>${esc(t().noFriends)}</p><button type="button" class="friends-button" data-message-action="people">${esc(t().people)}</button>`}</aside><section class="friend-message-thread" aria-label="${esc(t().title)}"><div class="friend-message-feedback" role="status" aria-live="polite">${esc(error || status)}</div>${peer?`<header class="friend-message-header"><div><p class="friends-eyebrow">${esc(t().with)}</p><h4>${esc(peer.displayName)}</h4><p>${esc(t().hint)}</p></div><div><button type="button" class="friends-button quiet" data-message-action="refresh" ${loading?'disabled':''}>${esc(t().refresh)}</button><button type="button" class="friends-button quiet" data-message-action="block">${esc(t().block)}</button></div></header>${cursor?`<button type="button" class="friends-button" data-message-action="older" ${loading?'disabled':''}>${esc(t().older)}</button>`:''}<ol class="friend-message-log" aria-label="${esc(t().title)}">${messages.map(m=>`<li class="friend-message ${m.mine?'is-mine':''}" data-message-id="${esc(m.id)}"><span class="friend-message-who">${esc(m.mine?t().you:peer.displayName)}</span>${m.deleted?`<p class="friends-muted">${esc(t().deleted)}</p>`:`${m.text?`<p class="friend-message-body">${esc(m.text)}</p>`:''}${m.track?trackCard(m.track,m.id):''}`}<time datetime="${esc(m.createdAt)}">${esc(new Date(m.createdAt).toLocaleTimeString(adapter.getLanguage?.() || 'pt',{hour:'2-digit',minute:'2-digit'}))}</time>${!m.deleted?`<button type="button" class="friends-button quiet" data-message-action="${m.mine?'delete':'report'}" data-message-id="${esc(m.id)}">${esc(m.mine?t().delete:t().report)}</button>`:''}</li>`).join('')}${!messages.length?`<li class="friend-message-empty">${esc(loading?t().loading:t().noMessages)}</li>`:''}</ol><form data-message-form><p class="friends-help">${esc(t().with)} <strong>${esc(peer.displayName)}</strong></p>${d.track?`${trackCard(d.track)}<button type="button" class="friends-button quiet" data-message-action="remove-track" ${sending?'disabled':''}>${esc(t().removeTrack)}</button>`:''}<label for="friendMessageText">${esc(t().text)}</label><textarea id="friendMessageText" rows="3" maxlength="2000" placeholder="${esc(t().placeholder)}" ${sending?'disabled':''}>${esc(d.text)}</textarea><div class="friend-message-send"><span class="friends-help" id="friendMessageCount">${d.text.length}/2000</span><button type="submit" class="friends-button primary" ${sending || loading?'disabled':''}>${esc(sending?t().sending:t().send)}</button></div></form>`:`<div class="friend-message-empty"><h4>${esc(t().empty)}</h4><p>${esc(t().hint)}</p></div>`}</section></div>`;
      const nextScroll=root.querySelector('.friend-message-log');
      if (nextScroll) {
        const nextAnchor = anchor && Array.from(nextScroll.children).find(row => row.dataset.messageId === anchor.dataset.messageId);
        nextScroll.scrollTop = nextAnchor
          ? nextScroll.scrollTop + nextAnchor.getBoundingClientRect().top - nextScroll.getBoundingClientRect().top - anchorOffset
          : bottom ? nextScroll.scrollHeight : scrollTop;
      }
      if(selection) { const input=root.querySelector('#friendMessageText'); if(input && !input.disabled) { input.focus({preventScroll:true});input.setSelectionRange(...selection); } }
    }
    async function onClick(event) {
      const button=event.target.closest('[data-message-action]'); if(!button || !root.contains(button) || button.disabled) return;
      if(account!==key()) { reset(); return; }
      const action=button.dataset.messageAction;
      if(action==='choose') return choose(button.dataset.relationshipId);
      if(action==='people') return adapter.onPeople?.();
      if(action==='refresh' || action==='older') return load(action==='older' ? 'older' : 'history');
      if(!peer) return;
      if(action==='remove-track') { draft().track=null;draft().requestId='';render();return; }
      const a=account,g=generation,r=peer.relationshipId;
      try {
        if(action==='block') { if(await adapter.onBlock?.(peer)) { if(valid(a,g,r)) { drafts.delete(r);peer=null;clearHistory();render();void adapter.onAccessRevoked?.(); } } return; }
        const message=messages.find(m=>m.id===button.dataset.messageId); if(!message) return;
        if(action==='play') {
          if(opening) return; opening=message.id; error='';render();
          const result=await adapter.openTrack(message.track,{...message,privateMessage:true});
          if(valid(a,g,r) && !result?.ok) error=t().unavailable;
        }
        if(action==='delete' && message.mine && scope.confirm(t().confirmDelete)) {
          const {message: removed} = await api('delete-message',{relationshipId:r,messageId:message.id},'POST');
          if(valid(a,g,r)) {
            // A refresh already in flight may have read the pre-deletion row.
            if (loading) { requestSequence++; loading=false; }
            messages = messages.map(row => row.id===removed.id ? removed : row);
          }
        }
        if(action==='report' && !message.mine) { await api('report-message',{relationshipId:r,messageId:message.id},'POST'); if(valid(a,g,r)) status=t().reported; }
      } catch(err) { if(valid(a,g,r)) {error=textError(err);if(err.code==='conversation_not_found'){peer=null;clearHistory();drafts.delete(r);void adapter.onAccessRevoked?.();}} }
      finally {if(a===account && g===generation){opening='';render();}}
    }
    root.addEventListener('click',onClick);
    root.addEventListener('submit',event=>{if(event.target.matches('[data-message-form]')){event.preventDefault();void send();}});
    root.addEventListener('input',event=>{if(event.target.id==='friendMessageText' && peer && account===key()){draft().text=event.target.value;draft().requestId='';root.querySelector('#friendMessageCount').textContent=`${event.target.value.length}/2000`;}});
    const timer=scope.setInterval(()=>{if(!loading && !sending && peer && !root.hidden && root.isConnected && root.getClientRects().length && document.visibilityState==='visible')void load();},30000);
    reset();
    return {
      setFriends(next) { if(account!==key()) reset();people=next || [];if(peer && !people.some(p=>p.relationshipId===peer.relationshipId)){drafts.delete(peer.relationshipId);peer=null;clearHistory();generation++;loading=false;sending=false;}render(); },
      choose,
      compose(track) { if(account!==key()) reset();pendingTrack=track;peer=null;clearHistory();generation++;requestSequence++;sending=false;loading=false;opening='';error='';status='';render(); },
      refresh:()=>load('history'), reset,
      render,
      destroy(){destroyed=true;generation++;scope.clearInterval(timer);root.replaceChildren();}
    };
  }
  scope.SonicFriendMessages={mount};
})(typeof window!=='undefined'?window:globalThis);
