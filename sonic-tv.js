/* One explicitly started YouTube player. Local plans never count as plays. */
(() => {
  "use strict";
  const P = SonicTvProgram;
  const el = name => document.getElementById("tv"+name);
  const panel = document.getElementById("sonicTvPanel");
  if (!panel) return;
  let active = false, deck, item, key, weekly = false, day, periodKey;
  let player = null, generation = 0, ready = false, started = false, pending = false;
  let alternateHost = false, resumeAt = 0;
  let timer, clock, retryable = false, persistent = true, offline = false;
  const demo = window.sonicOfflineLink?.tvDemo;
  const cache = new Map();
  let updates = [], fetching = false, checkAfter = 0;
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
    try { localStorage.setItem(key,JSON.stringify(deck.history())); }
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
    el("History").replaceChildren(...rows.map(([id,ms])=>{
      const info = deck.lookup(id);
      return info ? entry(info,format.format(ms)+" · "+P.themes[info.theme])
        : entry({title:"Set fora do catálogo atual"},format.format(ms));
    }));
    if (!rows.length) el("History").append(text("li",weekly?"Nenhum set iniciado nesta semana.":"Nenhum set iniciado hoje."));
  }
  function schedule() {
    if (!el("Schedule").open) return;
    const date = now(), current = P.slot(date);
    const selected = day ?? current.day;
    const genre = el("Genre").value;
    el("Days").hidden = !!genre;
    [...el("Days").children].forEach((button,i)=>button.setAttribute("aria-pressed",String(i===selected)));
    const rows = [];
    P.guideFor(date).forEach(({bands,show},index)=>{
      if (!genre && index!==selected) return;
      for (const entry of [...bands,show]) {
        if (genre && !entry.genres.includes(genre)) continue;
        const row = document.createElement(genre?"button":"div");
        const time = text("span",entry.range);
        const info = document.createElement("span");
        const activeNow = current.entry===entry;
        if (activeNow) row.setAttribute("aria-current","time");
        if (genre) {
          row.type = "button";
          info.append(text("small",P.days[index]),text("strong",entry.name));
          row.onclick = ()=>{
            day = index;
            el("Genre").value = "";
            schedule();
            el("Days").children[index].focus();
          };
        } else if (entry===show) {
          row.className = "tv-feature";
          time.append(text("small","Especial da noite"));
          info.append(text("strong",entry.name),text("small",entry.genres.map(id=>P.themes[id]).join(" · ")));
        } else {
          info.append(text("small",entry.name),text("strong",P.themes[entry.genres[0]]));
        }
        if (activeNow) time.append(text("em","Agora"));
        row.append(time,info);
        rows.push(row);
      }
    });
    el("Bands").replaceChildren(...rows);
    el("GuideNote").textContent = genre
      ? "Horário local. Toque em um resultado para ver a programação do dia."
      : "Horário local. A grade muda toda segunda. O set atual toca até o fim e o próximo depende dos vídeos disponíveis.";
  }
  function render() {
    const date = now(), band = P.slot(date);
    if (periodKey !== band.key) {
      periodKey = band.key;
      el("Period").textContent = P.days[band.day]+" · "+band.entry.name+" · "+band.entry.range;
      schedule();
    }
    const next = deck.plan(date).filter(set=>set.id!==item?.id).slice(0,2);
    el("Count").textContent = deck.left+" na seleção";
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
    el("Cover").hidden = !item || !!player;
    el("Cover").disabled = offline || pending;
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
    el("Reload").hidden = true;
    el("Cover").setAttribute("aria-busy","false");
    el("Cover").disabled = offline;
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
    // Keep an active sequence going when the last light set ends at lunch.
    // Browsing before playback still offers the explicit "other styles" choice.
    if (!item && play && deck.outside) {
      deck.expand();
      item = deck.plan(now())[0];
    }
    started = false;
    retryable = false;
    resumeAt = 0;
    el("Reload").hidden = true;
    clearTimeout(timer);
    if (!item) {
      destroy();
      render();
      if (deck.outside) status("Ainda há sets de outros estilos. Quer ampliar a programação?","Explorar outros estilos");
      else if (deck.skipped.size) status("Você passou pelos outros sets. Quer rever apenas os que pulou?","Ver os pulados");
      else if (deck.failed.size) status("Alguns vídeos não abriram. Os já tocados continuam fora da fila.","Tentar os pendentes");
      else status("Sem sets inéditos agora. A TV busca novidades enquanto estiver aberta e mantém seu histórico.");
      return;
    }
    if (play && ready) {
      // Reuse the player. Set the loading state first so synchronous failures
      // cannot be overwritten by a pending timer.
      wait();
      render();
      try { player.loadVideoById(item.id); } catch { unavailable(); }
    } else {
      render();
      status(demo?"Toque para testar a sequência simulada.":offline?"Prévia local sem conexão ao YouTube. Explore a fila com Próximo set.":
        "Toque para iniciar no YouTube. A sequência automática depende do player.");
    }
  }
  function blocked() {
    clearTimeout(timer);
    el("Reload").hidden = !ready || !!demo;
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
  function unavailable(code) {
    // A playback error is neither a play nor an instruction to consume the
    // queue. Discard this iframe, including late ENDED and duplicate errors.
    retryable = true;
    destroy();
    render();
    const reason = {
      2:"O YouTube não reconheceu este vídeo.",
      5:"O player do YouTube não conseguiu reproduzir este vídeo.",
      100:"Este vídeo foi removido ou está privado.",
      101:"O YouTube não permite reproduzir este vídeo aqui.",
      150:"O YouTube não permite reproduzir este vídeo aqui.",
      153:"O YouTube não conseguiu identificar a origem desta página."
    }[code] || "Não foi possível abrir o player.";
    const detail = Number.isInteger(code) ? " (YouTube " + code + ")" : "";
    status(reason + detail + " Use o link do YouTube ou escolha Próximo set.","Tentar novamente");
  }
  function step() {
    if (!active || !item || el("Next").disabled) return;
    const opening = pending || retryable;
    if (!deck.log.has(item.id)) deck.advance(item.id,"skip");
    if (!ready) destroy();
    select(ready);
    // A skip during API/iframe startup still belongs to the original play
    // request. Before the first play, Next should only browse the schedule.
    if (opening && item) return play();
  }
  function state(event) {
    if (!item || !ready || event.target!==player) return;
    const id = player.getVideoData()?.video_id;
    if (id!==item.id) return;
    if (event.data===1) {
      clearTimeout(timer);
      if (!started) {
        started = true;
        if (!deck.log.has(id)) {
          deck.advance(id,"playing",Date.now());
          save();
        }
        el("Reload").hidden = !!demo;
        render();
      }
      status(demo ? "Simulando a passagem de sets" : "Tocando agora");
    } else if (event.data===0 && started) {
      select(true);
    } else if (event.data===2 && started) status("Pausado");
    else if (event.data===3 && started) status("Carregando vídeo…");
  }
  function reloadVideo() {
    if (!active || !item || !ready || pending || demo) return;
    // PLAYING can still mean audio with a black surface. The parent cannot
    // inspect cross-origin pixels. Rebuild only on an explicit user request.
    let seconds;
    try { seconds = Number(player.getCurrentTime?.()); } catch { /* disconnected iframe */ }
    if (started) resumeAt = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    alternateHost = !alternateHost;
    destroy();
    return play();
  }
  async function play() {
    if (!active || pending) return;
    if (!item) {
      if (deck.outside) deck.expand();
      else if (deck.skipped.size) deck.skipped.clear();
      else deck.failed.clear();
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
    retryable = false;
    pending = true;
    el("Cover").disabled = true;
    el("Cover").setAttribute("aria-busy","true");
    wait();
    const valid = () => active && generation===attempt;
    try {
      const YT = demo || await loadDjYoutubeIframeApi();
      if (!valid()) return;
      const frame = el("Frame");
      const initialId = item.id;
      const mount = document.createElement("div");
      frame.replaceChildren(mount);
      el("Cover").setAttribute("aria-busy","false");
      el("Cover").hidden = true;
      player = new YT.Player(mount,{
        videoId:item.id, width:frame.clientWidth || 960, height:frame.clientHeight || 540,
        host:alternateHost ? "https://www.youtube-nocookie.com" : "https://www.youtube.com",
        playerVars:{playsinline:1,controls:1,autoplay:0,origin:location.origin,...(resumeAt ? {start:resumeAt} : {})},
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
            let id;
            try { id = player.getVideoData?.()?.video_id; } catch { /* iframe not ready */ }
            if ((id || initialId)===item?.id) unavailable(e.data);
          }
        }
      });
    } catch { if (valid()) unavailable(); }
  }
  // The static catalog works immediately. A feed failure never replaces it,
  // clears history, starts playback or advances a running player.
  async function replenish() {
    if (demo || offline || fetching || Date.now()<checkAfter || typeof fetch!=="function") return;
    fetching = true;
    try {
      const response = await fetch("/api/music?route=tv-sets",{
        credentials:"omit",signal:AbortSignal.timeout(12000)
      });
      if (!response.ok) throw Error("feed");
      const {sets} = await response.json();
      if (!Array.isArray(sets) || !sets.length) throw Error("empty");
      updates = sets.slice(0,64);
      checkAfter = Date.now()+6*3600000;
      if (!active) return;
      read();
      if (!deck.add(updates)) return;
      if (!item) select();
      else render();
    } catch {
      checkAfter = Date.now()+15*60000;
    } finally { fetching = false; }
  }
  function refresh() {
    if (!active || document.hidden) return;
    read();
    if (!player && !pending && !retryable && (periodKey!==P.slot(now()).key || deck.log.has(item?.id))) select();
    else if (periodKey!==P.slot(now()).key) render();
    replenish();
  }
  function scheduleTick() {
    clearTimeout(clock);
    if (!active) return;
    // Check on the local minute boundary, regardless of when TV was opened.
    clock = setTimeout(()=>{ refresh(); scheduleTick(); },60000-Date.now()%60000);
  }
  function setActive(value) {
    if (active===value) return;
    active = value;
    clearTimeout(clock);
    if (!active) {
      destroy();
      alternateHost = false;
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
    periodKey = "";
    day = undefined;
    el("Past").open = el("Schedule").open = false;
    el("Genre").value = "";
    el("Cover").disabled = offline;
    el("Cover").setAttribute("aria-label",demo?"Iniciar simulação":offline?"Imagem da programação local":"Assistir ao set no player do YouTube");
    if (updates.length) { read(); deck.add(updates); }
    select();
    replenish();
    scheduleTick();
  }
  P.days.forEach((d,i)=>{
    const button = text("button",d.slice(0,3));
    button.type = "button";
    button.setAttribute("aria-label",d);
    button.onclick = ()=>{ day=i; schedule(); };
    el("Days").append(button);
  });
  Object.entries(P.themes).sort((a,b)=>a[1].localeCompare(b[1],"pt-BR")).forEach(([id,label])=>{
    const option = text("option",label);
    option.value = id;
    el("Genre").append(option);
  });
  el("Genre").onchange = schedule;
  [...el("Ranges").children].forEach((button,i)=>{ button.onclick=()=>{weekly=Boolean(i);past();}; });
  el("Schedule").ontoggle = ()=>{
    if (!el("Schedule").open) day = undefined;
    else if (active) { refresh(); schedule(); }
  };
  el("Past").ontoggle = ()=>{if(active) past();};
  el("Next").onclick = step;
  el("Reload").onclick = reloadVideo;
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
