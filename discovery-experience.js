(function (root) {
  "use strict";
  const copy = {
    pt: { search: "Buscar nas suas faixas", placeholder: "Faixa, artista, estilo ou BPM", sort: "Ordenar faixas", recent: "Mais recentes", title: "Nome da faixa", artist: "Artista", empty: "Nenhuma faixa encontrada. Tente outro nome ou estilo.", play: "Ouvir aqui", opening: "Abrindo…", unavailable: "Não encontrei um preview desta faixa. Use os links da sua biblioteca para ouvir.", details: "Sobre esta faixa e mais opções", library: "Minhas faixas", outside: "Ouvir nas plataformas", preview: "Preview e fontes de áudio", count: (n, total) => `${n} de ${total} ${total === 1 ? "faixa" : "faixas"}` },
    en: { search: "Search your tracks", placeholder: "Track, artist, style or BPM", sort: "Sort tracks", recent: "Most recent", title: "Track name", artist: "Artist", empty: "No tracks found. Try another name or style.", play: "Listen here", opening: "Opening…", unavailable: "No preview found for this track. Use the links in your library to listen.", details: "About this track and more options", library: "My tracks", outside: "Listen on other platforms", preview: "Preview and audio sources", count: (n, total) => `${n} of ${total} ${total === 1 ? "track" : "tracks"}` },
    es: { search: "Buscar en tus pistas", placeholder: "Pista, artista, estilo o BPM", sort: "Ordenar pistas", recent: "Más recientes", title: "Nombre de la pista", artist: "Artista", empty: "No se encontraron pistas. Prueba otro nombre o estilo.", play: "Escuchar aquí", opening: "Abriendo…", unavailable: "No encontré un preview de esta pista. Usa los enlaces de tu biblioteca para escuchar.", details: "Sobre esta pista y más opciones", library: "Mis pistas", outside: "Escuchar en otras plataformas", preview: "Preview y fuentes de audio", count: (n, total) => `${n} de ${total} ${total === 1 ? "pista" : "pistas"}` }
  };
  Object.assign(copy.pt, { liked: "Curtidas", disliked: "Descartadas", style: "Filtrar por estilo", allStyles: "Todos os estilos", clearFilters: "Limpar busca e filtros", undo: "Desfazer", views: "Seções da biblioteca" });
  Object.assign(copy.en, { liked: "Liked", disliked: "Dismissed", style: "Filter by style", allStyles: "All styles", clearFilters: "Clear search and filters", undo: "Undo", views: "Library sections" });
  Object.assign(copy.es, { liked: "Me gustan", disliked: "Descartadas", style: "Filtrar por estilo", allStyles: "Todos los estilos", clearFilters: "Limpiar búsqueda y filtros", undo: "Deshacer", views: "Secciones de la biblioteca" });
  function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
  }
  const webCopy = {
    pt: { share: "Copiar link da faixa", saveHint: "Curta para guardar. Confira no Perfil o estado das suas faixas.", copyManually: "Copie este link para compartilhar", close: "Fechar", shared: "Link da faixa pronto para compartilhar.", opening: "Abrindo a faixa compartilhada…", opened: "Uma descoberta chegou até você. Dê play para ouvir.", loadingFailed: "Não consegui carregar a faixa. Confira a conexão e abra o link novamente.", missing: "Esta faixa não está disponível no catálogo agora. Você pode ouvir uma nova descoberta.", libraryHint: "Revise suas últimas 80 curtidas e 80 descartes. O estado abaixo confirma onde estas faixas estão salvas." },
    en: { share: "Copy track link", saveHint: "Like to save. Check your tracks’ save status in Profile.", copyManually: "Copy this link to share", close: "Close", shared: "Track link ready to share.", opening: "Opening the shared track…", opened: "A discovery found its way to you. Press play to listen.", loadingFailed: "The track could not load. Check your connection and open the link again.", missing: "This track is not available in the catalog right now. You can listen to a new discovery.", libraryHint: "Review your latest 80 likes and 80 rejected tracks. The status below confirms where these tracks are saved." },
    es: { share: "Copiar enlace de la pista", saveHint: "Dale me gusta para guardar. Comprueba el estado de tus pistas en Perfil.", copyManually: "Copia este enlace para compartir", close: "Cerrar", shared: "Enlace de la pista listo para compartir.", opening: "Abriendo la pista compartida…", opened: "Una nueva música llegó hasta ti. Pulsa reproducir para escuchar.", loadingFailed: "No se pudo cargar la pista. Comprueba la conexión y abre el enlace de nuevo.", missing: "Esta pista no está disponible en el catálogo ahora. Puedes escuchar un nuevo descubrimiento.", libraryHint: "Revisa tus últimos 80 likes y 80 descartes. El estado de abajo confirma dónde están guardadas estas pistas." }
  };
  function normalizeRecordingId(value) {
    if (typeof value !== "string") return "";
    return /^(?:(?:apple_music|bandcamp|soundcloud|deezer):[1-9]\d{0,19}|spotify:[A-Za-z0-9]{22}|youtube:[A-Za-z0-9_-]{11}|isrc:[A-Z]{2}[A-Z0-9]{3}\d{7}|mbid:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(value) ? value : "";
  }
  function parseTrackLink(value) {
    try {
      const url = new URL(value);
      if (!url.searchParams.has("track")) return null;
      const key = url.searchParams.get("track") || "";
      const style = url.searchParams.get("style") || "";
      const recordingId = normalizeRecordingId(url.searchParams.get("recording"));
      if (!key || key.length > 300 || !/^[a-z0-9_ ]+$/.test(key) || !/^[a-z][a-z0-9_]{0,79}$/.test(style)) return { invalid: true };
      if (url.searchParams.has("recording") && (!recordingId || url.searchParams.getAll("recording").length !== 1)) return { invalid: true };
      return recordingId ? { key, style, recordingId } : { key, style };
    } catch (_) { return null; }
  }
  function buildTrackLink({ key, style, recordingId = "", language = "en", baseUrl = "https://sonicsearch.app/" }) {
    // Share a catalog identity, never a user-supplied media URL or profile data.
    const url = new URL("/", baseUrl);
    if (!/^https?:$/.test(url.protocol)) throw new Error("Invalid share origin");
    url.searchParams.set("track", key);
    url.searchParams.set("style", style);
    if (recordingId) url.searchParams.set("recording", recordingId);
    url.searchParams.set("lang", ["pt", "en", "es"].includes(language) ? language : "en");
    const parsed = parseTrackLink(url.href);
    if (!parsed || parsed.invalid) throw new Error("Invalid catalog identity");
    return url.href;
  }
  function selectTracks(entries, query = "", order = "recent", locale = "pt", labelStyle = value => value, style = "") {
    const explicitTempos = new Set();
    const textQuery = normalize(query).replace(/(?:^|\s)(?:(\d+(?:[.,]\d+)?)\s*bpm|bpm\s*(\d+(?:[.,]\d+)?))(?=\s|$)/g,
      (_phrase, numberFirst, bpmFirst) => {
        explicitTempos.add(Number((numberFirst || bpmFirst).replace(",", ".")));
        return " ";
      });
    if (explicitTempos.size > 1) return [];
    const terms = textQuery.split(/\s+/).filter(Boolean).map(text => ({
      text,
      bpm: /^\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : null
    }));
    const matches = entries.filter(entry => {
      if (style && entry.style !== style) return false;
      const savedTempo = Number(entry.bpmExact);
      const bpm = Number.isFinite(savedTempo) && savedTempo > 0 ? savedTempo : null;
      if (explicitTempos.size && !explicitTempos.has(bpm)) return false;
      const text = normalize([entry.song, entry.artist, entry.style, labelStyle(entry.style)].join(" "));
      return terms.every(term => text.includes(term.text) || (term.bpm !== null && term.bpm === bpm));
    });
    if (order === "title" || order === "artist") {
      const key = order === "title" ? "song" : "artist";
      matches.sort((a, b) => String(a[key] || "").localeCompare(String(b[key] || ""), locale, { sensitivity: "base" }));
    } else matches.sort((a, b) => (Date.parse(b.likedAt) || 0) - (Date.parse(a.likedAt) || 0));
    return matches;
  }
  function syncLibraryView(doc = root.document) {
    const section = doc?.querySelector?.(".profile-library-section");
    if (!section) return;
    const view = section.dataset.libraryView === "disliked" ? "disliked" : "liked";
    section.querySelectorAll("[data-library-view]").forEach(button => {
      const active = button.dataset.libraryView === view;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("active", active);
    });
    section.querySelectorAll("[data-library-kind]").forEach(panel => { panel.hidden = panel.dataset.libraryKind !== view; });
  }
  function mountListeningRoom(doc) {
    const html = doc?.documentElement;
    if (html?.dataset?.webAudience !== "true" || html.dataset.sonicNativeApp === "true" ||
        html.classList?.contains("sonic-ios-app") || html.classList?.contains("app-store-mode") ||
        root.SONIC_SEARCH_APP_STORE_MODE || root.SONIC_SEARCH_IOS_APP || html.dataset.sonicSimulation === "true" || html.dataset.simulation === "true" ||
        root.SonicReleaseFlags?.simulation || root.SONIC_SEARCH_SIMULATION ||
        !/^https?:$/.test(root.location?.protocol || "")) return;
    try {
      if (new URLSearchParams(root.location.search).has("iosApp")) return;
      if (root.Capacitor?.isNativePlatform?.()) return;
    } catch (_) { return; }
    if (doc.getElementById("webStylePicker")) return;
    const panel = doc.getElementById("swipeStartPanel");
    const stage = panel?.querySelector(".swipe-start-stage");
    const controls = ["discoverGenreBrowser", "discoverRockShortcuts", "discoverStyleShortcuts"]
      .map(id => doc.getElementById(id)).filter(Boolean);
    if (!stage || !controls.length) return;
    let shelf = doc.getElementById("discoverExplore");
    if (!shelf) {
      shelf = doc.createElement("div");
      shelf.id = "discoverExplore";
      shelf.className = "discover-explore";
    }
    // Move the existing controls, keeping listeners, IDs and keyboard order.
    // Native builds retain their original layout.
    for (const control of controls) shelf.append(control);
    stage.after(shelf);
  }
  function mount(adapter) {
    const doc = root.document;
    root.SonicWebRefresh?.mount();
    mountListeningRoom(doc);
    root.SonicWebStylePicker?.mount({ ...adapter.stylePicker, language: adapter.language });
    root.SonicWebRefresh?.mountDiscoveryHome();
    const c = () => copy[adapter.language()] || copy.pt;
    function render() {
      doc.querySelectorAll("[data-experience-copy]").forEach(el => { el.textContent = c()[el.dataset.experienceCopy] || ""; });
      const web = { ...(webCopy[adapter.language()] || webCopy.en), ...(adapter.storageState?.() || {}) };
      doc.querySelectorAll("[data-web-copy]").forEach(el => { el.textContent = web[el.dataset.webCopy] || ""; });
      const hint = doc.getElementById("profileLibraryHint");
      if (hint) hint.textContent = web.libraryHint;
      const search = doc.getElementById("librarySearch");
      if (search) search.placeholder = c().placeholder;
      const views = doc.getElementById("libraryViews");
      if (views) views.setAttribute("aria-label", c().views);
      adapter.renderLibrary();
      syncLibraryView(doc);
    }
    doc.getElementById("librarySearch")?.addEventListener("input", () => adapter.renderLibrary());
    doc.getElementById("libraryOrder")?.addEventListener("change", () => adapter.renderLibrary());
    doc.getElementById("libraryStyle")?.addEventListener("change", () => adapter.renderLibrary());
    doc.getElementById("libraryFiltersClear")?.addEventListener("click", () => {
      for (const [id, value] of [["librarySearch", ""], ["libraryStyle", ""], ["libraryOrder", "recent"]]) {
        const input = doc.getElementById(id);
        if (input) input.value = value;
      }
      adapter.renderLibrary();
      doc.getElementById("librarySearch")?.focus({ preventScroll: true });
    });
    doc.getElementById("libraryViews")?.addEventListener("click", event => {
      const target = event.target.closest?.("[data-library-view]");
      const section = doc.querySelector(".profile-library-section");
      if (!target || !section) return;
      section.dataset.libraryView = target.dataset.libraryView;
      syncLibraryView(doc);
    });
    doc.getElementById("discoveryLibraryBtn")?.addEventListener("click", () => {
      adapter.openLibrary();
      root.requestAnimationFrame(() => {
        doc.getElementById("librarySearch")?.focus({ preventScroll: true });
        doc.getElementById("profileLibraryTitle")?.scrollIntoView({ behavior: "auto", block: "start" });
      });
    });
    root.addEventListener("sonic:language-changed", render);
    root.addEventListener("sonic:online-session-changed", render);
    root.addEventListener("sonic:profile-changed", () => {
      for (const [id, value] of [["librarySearch", ""], ["libraryStyle", ""], ["libraryOrder", "recent"]]) {
        const input = doc.getElementById(id);
        if (input) input.value = value;
      }
      const section = doc.querySelector(".profile-library-section");
      if (section) section.dataset.libraryView = "liked";
      const status = doc.getElementById("libraryReplayStatus");
      if (status) { status.textContent = ""; status.hidden = true; }
      root.queueMicrotask(render);
    });
    render();
  }
  const api = { copy, webCopy, normalize, normalizeRecordingId, selectTracks, syncLibraryView, parseTrackLink, buildTrackLink, mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SonicDiscoveryExperience = api;
})(typeof window !== "undefined" ? window : globalThis);
