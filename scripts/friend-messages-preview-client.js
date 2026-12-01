// Only injected by the localhost fixture. No real login or service credentials.
(function () {
  const box=document.createElement('aside');box.id='messagePreviewTools';
  box.style.cssText='position:relative;z-index:10000;margin:12px;padding:14px;border:1px solid #8de1ce;border-radius:10px;background:#09292d;color:#eafff8;font:15px/1.5 system-ui;';
  box.innerHTML='<strong>PRÉVIA LOCAL · contas fictícias</strong><p>Mensagens persistem só neste computador. A faixa de teste toca um tom sintético de 8 segundos.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><a href="/__lab" style="color:#96ffdc">Trocar conta de teste</a><button type="button" id="messagePreviewFriends">Abrir conversas</button><button type="button" id="messagePreviewTrack">Abrir faixa de teste</button></div><p id="messagePreviewStatus" role="status"></p>';
  document.body.prepend(box);
  document.getElementById('messagePreviewFriends').onclick=async()=>{
    if(typeof friendsController==='undefined'||!friendsController){document.getElementById('messagePreviewStatus').textContent='Aguarde o aplicativo carregar.';return;}
    if(document.querySelector('#tasteCalibrationScreen:not(.hidden)'))skipOrCancelInitialTasteCalibration();
    setActiveAppTab('friends');await friendsController.open();
    document.querySelector('[data-friends-action="messages"]')?.click();
  };
  document.getElementById('messagePreviewTrack').onclick=async()=>{
    if(typeof restoreRecommendationSurfaceSnapshot!=='function'){document.getElementById('messagePreviewStatus').textContent='Aguarde o aplicativo carregar.';return;}
    document.getElementById('messagePreviewStatus').textContent='Preparando o áudio sintético de teste…';
    let sample=null;
    try {
      const overview=await requestFriendsApi({action:'overview'});
      for(const person of overview.friends) {
        const conversation=await requestFriendsApi({action:'conversation',relationshipId:person.relationshipId});
        sample=conversation.messages.find(message=>message.track?.artist==='Sonic Lab' && message.track?.title==='Sinal de teste (Live)');
        if(sample)break;
      }
    } catch(_) {}
    if(!sample){document.getElementById('messagePreviewStatus').textContent='Use Ana ou Bia, que já têm o cartão de teste na conversa. Caio pode recebê-lo depois de aceitar uma amizade.';return;}
    const result=await openFriendsDiscovery(sample.track,{...sample,privateMessage:true});
    if(!result?.ok){document.getElementById('messagePreviewStatus').textContent='Não foi possível preparar o áudio local. Tente novamente.';return;}
    document.getElementById('messagePreviewStatus').textContent='No player, escolha “Enviar para amigo”, selecione o destinatário e confirme.';
    document.getElementById('sendTrackToFriendBtn')?.scrollIntoView({block:'center'});
  };
})();
