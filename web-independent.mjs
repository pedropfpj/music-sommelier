import {
  officialTrack, publisherCsv, publisherReport, publisherStyles, publisherTracks, reviewedSources, reviewedTracks, uniqueTracks
} from "./web-independent-source.mjs?v=20270101indie1";

// Use the project's own publisher records on loopback. No CSV or audit
// report is needed in a distribution with the compact, reviewed index.
const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const releasePacks = {
  atmospheric_techno: "hypnotic_techno", classic_trance: "progressive_trance", psytechno: "peak_time_techno"
};
const copy = {
  pt: {
    title: "Bandcamp e SoundCloud", notice: "Os players oficiais precisam de internet. Escolha a faixa e toque no play do serviço.",
    close: "Fechar", genres: "Tags dos lançamentos", styles: "Estilos do catálogo", style: "Estilo", filter: "Artista ou faixa",
    loading: "Carregando a seleção…", failed: "Não foi possível carregar esta seleção.", retry: "Tentar de novo",
    empty: "Nenhuma faixa encontrada neste estilo.", count: n => n === 1 ? "1 faixa" : n + " faixas",
    direct: name => "Abrir no " + name, offline: "Sem internet. Reconecte e selecione a faixa novamente."
  },
  en: {
    title: "Bandcamp and SoundCloud", notice: "Official players require internet access. Choose a track and press play in the player.",
    close: "Close", genres: "Release tags", styles: "Catalog styles", style: "Style", filter: "Artist or track",
    loading: "Loading selection…", failed: "Could not load this selection.", retry: "Try again",
    empty: "No tracks found in this style.", count: n => n === 1 ? "1 track" : n + " tracks",
    direct: name => "Open on " + name, offline: "Offline. Reconnect and select the track again."
  },
  es: {
    title: "Bandcamp y SoundCloud", notice: "Los reproductores oficiales requieren internet. Elige una pista y pulsa reproducir en el servicio.",
    close: "Cerrar", genres: "Etiquetas del lanzamiento", styles: "Estilos del catálogo", style: "Estilo", filter: "Artista o pista",
    loading: "Cargando la selección…", failed: "No se pudo cargar esta selección.", retry: "Reintentar",
    empty: "No se encontraron pistas de este estilo.", count: n => n === 1 ? "1 pista" : n + " pistas",
    direct: name => "Abrir en " + name, offline: "Sin internet. Vuelve a conectarte y elige la pista de nuevo."
  }
};

async function read(path, signal, csv = false) {
  const response = await fetch(path, { signal, mode: "same-origin", redirect: "error", credentials: "omit" });
  if (!response.ok) throw new Error("catalog_" + response.status);
  return csv ? response.text() : response.json();
}

async function load(style, signal) {
  if (!local) {
    const index = await read("data/independent-catalog.json?v=20270101indie1", signal);
    if (index?.version !== 1 || !Array.isArray(index.tracks)) throw new Error("catalog_version");
    return index.tracks;
  }
  const packStyle = releasePacks[style] || style;
  if (Object.hasOwn(reviewedSources, packStyle)) {
    const pack = await read(reviewedSources[packStyle], signal);
    if (pack?.style !== packStyle || !Array.isArray(pack.records)) throw new Error("catalog_style");
    return reviewedTracks({
      ...pack,
      records: pack.records.filter(({ row, proof }) =>
        ["bandcamp", "soundcloud"].includes(proof?.provider) && window.reviewedCatalogRowMatches(row, proof))
    });
  }
  const rows = window.parseDatasetCsvRecords(await read(publisherCsv, signal, true));
  return publisherTracks(rows, await read(publisherReport, signal));
}

function safeRoute(track) {
  if (!track || typeof track.artist !== "string" || typeof track.song !== "string" ||
      !track.artist.trim() || !track.song.trim() || typeof track.style !== "string") return false;
  return officialTrack(track.id, track.url) &&
    !window.trackBlockedForStyle(track.style, { ...track, recording_id: track.id, source_url: track.url });
}

const key = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[‘’]/g, "'").toLowerCase().trim();
const service = track => track.id.startsWith("bandcamp:") ? "Bandcamp" : "SoundCloud";
function embed(track) {
  const [provider, id] = track.id.split(":");
  if (provider === "bandcamp") {
    return "https://bandcamp.com/EmbeddedPlayer/v=2/track=" + id +
      "/size=large/bgcol=111114/linkcol=ff927c/tracklist=false/artwork=small/transparent=true/";
  }
  const params = new URLSearchParams({
    url: "https://api.soundcloud.com/tracks/" + id, auto_play: "false",
    color: "#ff927c", hide_related: "true", show_comments: "false", visual: "false"
  });
  return "https://w.soundcloud.com/player/?" + params;
}

export function createIndependentDialog(mainSelect, releases) {
  const dialog = document.createElement("dialog");
  dialog.id = "independentDialog";
  dialog.setAttribute("aria-labelledby", "independentTitle");
  dialog.setAttribute("aria-describedby", "independentNotice");
  dialog.innerHTML = `
    <header><h2 id="independentTitle"></h2><button type="button" id="independentClose" autofocus>×</button></header>
    <p id="independentNotice"></p>
    <div class="independent-fields">
      <label><span></span><select id="independentStyle"></select></label>
      <label><span></span><input type="search" autocomplete="off" id="independentSearch"></label>
    </div>
    <div id="independentPlayer" hidden></div>
    <p id="independentStatus" role="status"></p>
    <button type="button" id="independentRetry" hidden></button>
    <div id="independentResults"></div>`;
  document.body.append(dialog);
  const find = id => dialog.querySelector("#independent" + id);
  const style = find("Style"), filter = find("Search"), player = find("Player");
  const results = find("Results"), status = find("Status"), retry = find("Retry");
  let text, entries = [], activeButton, pending, cached;
  const clearPlayer = () => {
    // A filter can temporarily detach the selected row.
    activeButton?.setAttribute("aria-pressed", "false");
    activeButton = undefined;
    player.replaceChildren();
    player.hidden = true;
  };
  function selectTrack(track, button) {
    if (!dialog.open || button.parentNode !== results) return;
    if (navigator.onLine === false) { status.textContent = text.offline; return; }
    status.textContent = text.count(results.childElementCount);
    // The app dispatches sonic:stop-universal-playback synchronously.
    // Release the previous owner before assigning the new frame.
    window.stopAllActivePlayback({ reason: "independent_player" });
    clearPlayer();
    activeButton = button;
    button.setAttribute("aria-pressed", "true");
    const name = service(track);
    const frame = document.createElement("iframe");
    frame.title = name + " · " + track.artist + " — " + track.song;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.src = embed(track);
    const link = document.createElement("a");
    link.href = track.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = text.direct(name) + " ↗";
    const credit = document.createElement("strong");
    credit.textContent = track.artist + " — " + track.song;
    player.append(credit, frame, link);
    player.hidden = false;
    player.scrollIntoView({ block: "nearest" });
  }
  function makeEntry(track) {
    const row = document.createElement("button");
    row.type = "button";
    row.dataset.recordingId = track.id;
    row.setAttribute("aria-pressed", "false");
    const title = document.createElement("strong");
    const artist = document.createElement("span");
    const source = document.createElement("small");
    title.textContent = track.song;
    artist.textContent = track.artist;
    source.textContent = service(track);
    row.append(title, artist, source);
    row.addEventListener("click", () => selectTrack(track, row));
    return { row, label: key(track.artist + " " + track.song) };
  }
  function render() {
    if (!dialog.open || filter.disabled) return;
    const query = key(filter.value);
    const terms = query.split(/[\s,;/\u2010-\u2015-]+/u).filter(Boolean);
    let count = 0;
    // Restore detached rows in catalog order without rebuilding the other buttons.
    for (const { row, label } of entries) {
      const matches = !query || label.includes(query) ||
        (terms.length > 1 && terms.every(term => label.includes(term)));
      if (!matches) {
        if (row.parentNode === results) row.remove();
        continue;
      }
      if (row.parentNode !== results) results.insertBefore(row, results.children[count] || null);
      count++;
    }
    const message = count ? text.count(count) : text.empty;
    if (status.textContent !== message) status.textContent = message;
    results.scrollTop = 0;
  }
  async function changeStyle() {
    pending?.abort();
    const request = pending = new AbortController();
    const value = style.value;
    const timeout = setTimeout(() => request.abort(), 10000);
    clearPlayer();
    entries = [];
    results.replaceChildren();
    filter.value = "";
    filter.disabled = true;
    retry.hidden = true;
    status.textContent = text.loading;
    try {
      // Retain only the last compact projection, never raw receipts or media.
      const source = local ? reviewedSources[releasePacks[value] || value] || publisherCsv : "index";
      const rows = cached?.source === source ? cached.rows : await load(value, request.signal);
      if (!dialog.open || request !== pending) return;
      if (rows.length) cached = { source, rows };
      const field = Object.hasOwn(releases, value) ? "genre" : "style";
      const tracks = uniqueTracks(rows.filter(track => track?.[field] === value && safeRoute(track)));
      if (!tracks.length) throw new Error("catalog_empty");
      entries = tracks.map(makeEntry);
      filter.disabled = false;
      render();
    } catch {
      if (!dialog.open || request !== pending) return;
      status.textContent = text.failed;
      retry.hidden = false;
    } finally { clearTimeout(timeout); }
  }
  function reset() {
    pending?.abort();
    pending = undefined;
    cached = undefined;
    clearPlayer();
    entries = [];
    results.replaceChildren();
  }
  function close() {
    reset();
    dialog.close();
  }
  find("Close").addEventListener("click", close);
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  filter.addEventListener("input", render);
  style.addEventListener("change", changeStyle);
  retry.addEventListener("click", changeStyle);
  const listeners = [
    ["sonic:stop-universal-playback", clearPlayer],
    ["sonic:profile-changed", close], ["sonic:language-changed", close], ["pagehide", close]
  ];
  for (const [event, handler] of listeners) window.addEventListener(event, handler);
  return {
    open(requested, language) {
      text = copy[language] || copy.pt;
      find("Title").textContent = text.title;
      find("Notice").textContent = text.notice;
      find("Close").setAttribute("aria-label", text.close);
      style.previousElementSibling.textContent = text.style;
      filter.previousElementSibling.textContent = text.filter;
      retry.textContent = text.retry;
      const group = document.createElement("optgroup");
      group.label = text.genres;
      for (const [id, name] of Object.entries(releases)) group.append(new Option(name, id));
      const catalog = document.createElement("optgroup");
      catalog.label = text.styles;
      for (const option of mainSelect.options) {
        if (Object.hasOwn(reviewedSources, option.value) || publisherStyles.has(option.value)) {
          catalog.append(new Option(option.textContent.trim(), option.value));
        }
      }
      style.replaceChildren(group, catalog);
      style.value = requested;
      if (!style.value) style.selectedIndex = 0;
      dialog.showModal();
      void changeStyle();
    },
    destroy() {
      close();
      for (const [event, handler] of listeners) window.removeEventListener(event, handler);
      dialog.remove();
    }
  };
}
