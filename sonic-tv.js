/* One explicitly started YouTube player. Local plans never count as plays. */
(() => {
  "use strict";
  const P = SonicTvProgram;
  const el = name => document.getElementById("tv"+name);
  const panel = document.getElementById("sonicTvPanel");
  if (!panel) return;
  let active = false, deck, item, key, weekly = false, day, periodKey;
  let player = null, generation = 0, ready = false, started = false, pending = false;
  let timer, clock, errors = 0, persistent = true, offline = false;
  const demo = window.sonicOfflineLink?.tvDemo;
  const cache = new Map();
  const formats = [];
  let queueKey = null, shownId = "", lastArt = "", entrance = null;
  function revealTitle() {
    entrance?.cancel();
    entrance = null;
    if (!el("Name").animate || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    try {
      entrance = el("Name").animate([
        {opacity:.8,transform:"translateY(4px)"}, {opacity:1,transform:"translateY(0px)"}
      ],{duration:145,easing:"cubic-bezier(.2,.75,.25,1)"});
    } catch { /* the title is already visible */ }
  }
  const now = () => new Date();
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(data)) throw Error("history");
      deck.merge(data);
    } catch { persistent = false; }
    el("Storage").textContent = persistent ? "" : "Sem armazenamento. O histórico e o bloqueio de repetições podem durar só nesta sessão.";
  }
  function save() {
    read();
    try { localStorage.setItem(key,JSON.stringify([...deck.log])); }
    catch {
      persistent = false;
      el("Storage").textContent = "Histórico só nesta sessão. Um set pode voltar ao reabrir o app.";
    }
  }
  function text(tag,value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }
  function entry(set,caption) {
    const li = document.createElement("li");
    li.append(text("small",caption),text("strong",set.title));
    return li;
  }
  function past() {
    const date = now();
    const today = P.recent(deck.log,date,false);
    el("PastCount").textContent = today.length+" hoje";
    if (!el("Past").open) return;
    [...el("Ranges").children].forEach((button,i)=>button.setAttribute("aria-pressed",String(i===Number(weekly))));
    const rows = weekly ? P.recent(deck.log,date,true) : today;
    const format = formats[Number(weekly)] ??= new Intl.DateTimeFormat("pt-BR",{weekday:weekly?"short":undefined,hour:"2-digit",minute:"2-digit"});
    el("History").replaceChildren(...rows.map(([id,ms])=>entry(deck.byId.get(id),format.format(ms)+" · "+P.themes[deck.byId.get(id).theme])));
    if (!rows.length) el("History").append(text("li",weekly?"Nenhum set iniciado nesta semana.":"Nenhum set iniciado hoje."));
  }
  function schedule() {
    if (!el("Schedule").open) return;
    const current = P.slot(now());
    [...el("Days").children].forEach((button,i)=>button.setAttribute("aria-pressed",String(i===day)));
    el("Bands").replaceChildren(...P.week[day].map((theme,i)=>{
      const row = document.createElement("div");
      row.append(text("span",P.periods[i]),text("strong",P.themes[theme]));
      if (current.day===day && current.period===i) row.setAttribute("aria-current","time");
      return row;
    }));
  }
  function render() {
    const date = now(), band = P.slot(date);
    if (periodKey !== band.key) {
      periodKey = band.key;
      day = band.day;
      el("Period").textContent = P.days[day]+" · "+P.periods[band.period];
      schedule();
    }
    const next = deck.plan(date).filter(set=>set.id!==item?.id).slice(0,2);
    const left = deck.byId.size - deck.log.size - deck.failed.size - deck.skipped.size - deck.outside;
    el("Count").textContent = left+" na seleção";
    // A PLAYING confirmation usually leaves both predictions intact.
    // Preserve those DOM nodes and any ongoing entrance instead of replaying it.
    const signature = next.length ? next.map(x=>x.id).join("/") : (item?"last":"done");
    if (signature !== queueKey) {
      queueKey = signature;
      el("Queue").replaceChildren(...next.map((x,i)=>entry(x,"0"+(i+1)+"  /  "+P.themes[x.theme])));
      if (!next.length) el("Queue").append(text("li",item?"Última opção desta seleção.":"Fila encerrada."));
    }
    el("Next").disabled = !next.length && started && !deck.outside;
    el("Next").hidden = !item;
    el("Link").hidden = !item || offline || !!demo;
    el("Cover").hidden = !item || !!player || pending;
    el("Frame").parentElement.hidden = !item;
    if (!player && !pending && item && lastArt!==item.theme) {
      lastArt=item.theme;
      el("Art").src = "web-style-art/v1/photo/"+item.theme+".webp";
    }
    if (item && item.id===shownId) { past(); return; }
    shownId = item?.id || "";
    el("Theme").textContent = item ? P.themes[item.theme] : "Fim da seleção";
    el("Name").textContent = item?.title || (deck.outside?"Fim dos sets leves do almoço.":deck.failed.size || deck.skipped.size?"Sem outros sets disponíveis agora.":"Todos os sets desta seleção já tocaram.");
    if (item) {
      el("Link").href = "https://www.youtube.com/watch?v="+item.id;
      el("Link").textContent = item.channel+" · YouTube ↗";
      revealTitle();
    }
    past();
  }
  function status(message,action="") {
    el("Status").textContent = message;
    el("Resume").textContent = action;
    el("Resume").hidden = !action;
  }
  function destroy() {
    generation++;
    clearTimeout(timer);
    const old = player;
    player = null;
    pending = ready = started = false;
    try { old?.destroy(); } catch {}
    el("Frame").replaceChildren();
  }
  function syncSound() {
    if (!ready || !player) return;
    if (!audioEnabled || audioUnavailable || audioVolume<=.001) player.mute();
    else { player.setVolume(Math.round(100*audioVolume)); player.unMute(); }
  }
  function select(play=false) {
    read();
    item = deck.plan(now())[0];
    started = false;
    clearTimeout(timer);
    if (!item) {
      destroy();
      render();
      if (deck.outside) status("Ainda há sets de outros estilos. Quer ampliar a programação?","Explorar outros estilos");
      else if (deck.skipped.size) status("Você passou pelos outros sets. Quer rever apenas os que pulou?","Ver os pulados");
      else if (deck.failed.size) status("Alguns vídeos não abriram. Os já tocados continuam fora da fila.","Tentar os pendentes");
      else status("Quando houver novos vídeos, eles aparecerão aqui. Seu histórico foi mantido.");
      return;
    }
    if (play && ready) {
      // Send the switch before doing any DOM work. Never create a second iframe.
      try { player.loadVideoById(item.id); } catch { failed(); return; }
      wait();
      render();
    } else {
      render();
      status(demo?"Toque para testar a sequência simulada.":offline?"Prévia local sem conexão ao YouTube. Explore a fila com Próximo set.":
        "Toque para iniciar no YouTube. A sequência automática depende do player.");
    }
  }
  function blocked() {
    clearTimeout(timer);
    status("Se o vídeo não iniciou, toque em Reproduzir ou use o player.","Reproduzir");
  }
  function wait() {
    clearTimeout(timer);
    status("Abrindo o set…");
    timer = setTimeout(()=>{
      if (!active || started) return;
      if (ready) blocked();
      else unavailable();
    },12000);
  }
  function unavailable() {
    destroy();
    render();
    status("Não foi possível abrir o player. Confira a conexão ou abra no YouTube.","Tentar novamente");
  }
  function failed(code) {
    if (!ready || !item || ![2,5,100,101,150].includes(code)) return unavailable();
    if (!started) deck.advance(item.id,"error");
    if (++errors >= 2) {
      destroy();
      select();
      if (item) status("Dois vídeos não abriram. Toque para continuar com outro set.");
    } else select(true);
  }
  function step() {
    if (!active || !item || el("Next").disabled) return;
    if (!started) deck.advance(item.id,"skip");
    if (!ready) destroy();
    select(ready);
  }
  function state(event) {
    if (!item || !ready || event.target!==player) return;
    const id = player.getVideoData()?.video_id;
    if (id!==item.id) return;
    if (event.data===1) {
      clearTimeout(timer);
      if (!started) {
        started = true;
        errors = 0;
        deck.advance(id,"playing",Date.now());
        save();
        render();
      }
      status(demo ? "Simulando a passagem de sets" : "Tocando agora");
    } else if (event.data===0 && started) {
      select(true);
    } else if (event.data===2 && started) status("Pausado");
    else if (event.data===3 && started) status("Carregando vídeo…");
  }
  async function play() {
    if (!active || pending) return;
    if (!item) {
      if (deck.outside) deck.expand();
      else if (deck.skipped.size) deck.skipped.clear();
      else deck.failed.clear();
      errors = 0;
      select();
      if (!item) return;
    }
    if (offline) {
      status("O YouTube está desativado nesta cópia de teste. Use Próximo set para conhecer a programação.");
      return;
    }
    if (ready) {
      wait();
      try { player.playVideo(); } catch { unavailable(); }
      return;
    }
    const attempt = ++generation;
    pending = true;
    wait();
    const valid = () => active && generation===attempt;
    try {
      const YT = demo || await loadDjYoutubeIframeApi();
      if (!valid()) return;
      const mount = document.createElement("div");
      el("Frame").replaceChildren(mount);
      el("Cover").hidden = true;
      player = new YT.Player(mount,{
        videoId:item.id, width:"100%", height:"100%",
        playerVars:{playsinline:1,controls:1,autoplay:0,origin:location.origin},
        events:{
          onReady(event) {
            if (!valid() || player!==event.target) return;
            pending = false;
            ready = true;
            try { syncSound(); player.playVideo(); } catch { unavailable(); }
          },
          onStateChange:e=>{ if (valid()) state(e); },
          onAutoplayBlocked:()=>{ if (valid() && !started) blocked(); },
          onError:e=>{
            if (!valid() || e.target!==player) return;
            const id = player.getVideoData?.()?.video_id;
            if (!id || id===item?.id) failed(e.data);
          }
        }
      });
    } catch { if (valid()) unavailable(); }
  }
  function refresh() {
    if (!active || document.hidden) return;
    read();
    if (!player && !pending && (periodKey!==P.slot(now()).key || deck.log.has(item?.id))) select();
    else if (periodKey!==P.slot(now()).key) render();
  }
  function setActive(value) {
    if (active===value) return;
    active = value;
    clearInterval(clock);
    if (!active) {
      destroy();
      entrance?.cancel(); entrance=null;
      shownId=""; item=null;
      return;
    }
    offline = Boolean(window.sonicOfflineLink) && !demo;
    key = storageKeyForSession("sonic_tv_v1") || "sonic_tv_v1:guest";
    if (demo) key = "sonic_tv_mock_v1";
    if (!cache.has(key)) cache.set(key,P.create(sonicTvSets));
    deck = cache.get(key);
    persistent = true;
    weekly = false;
    errors = 0;
    periodKey = "";
    el("Past").open = el("Schedule").open = false;
    el("Cover").disabled = offline;
    el("Cover").setAttribute("aria-label",demo?"Iniciar simulação":offline?"Imagem da programação local":"Assistir ao set no player do YouTube");
    select();
    clock = setInterval(refresh,60000);
  }
  P.days.forEach((d,i)=>{
    const button = text("button",d.slice(0,3));
    button.type = "button";
    button.setAttribute("aria-label",d);
    button.onclick = ()=>{ day=i; schedule(); };
    el("Days").append(button);
  });
  [...el("Ranges").children].forEach((button,i)=>{ button.onclick=()=>{weekly=Boolean(i);past();}; });
  el("Schedule").ontoggle = ()=>{if(active) schedule();};
  el("Past").ontoggle = ()=>{if(active) past();};
  el("Next").onclick = step;
  el("Cover").onclick = el("Resume").onclick = play;
  window.addEventListener("storage",e=>{if(active && e.key===key){refresh();render();}});
  window.addEventListener("pagehide",()=>setActive(false));
  window.addEventListener("pageshow",()=>{if(panel.classList.contains("active")) setActive(true);});
  window.addEventListener("sonic:stop-universal-playback",()=>{
    if (!active) return;
    setActive(false);
    queueMicrotask(()=>{
      if (!active && panel.classList.contains("active") && !panel.closest(".hidden,[hidden]")) setActive(true);
    });
  });
  document.addEventListener("visibilitychange",refresh);
  window.SonicTV = {setActive,syncSound};
})();
