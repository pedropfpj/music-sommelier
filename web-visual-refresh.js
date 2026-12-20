(function (root) {
  "use strict";
  const doc = root.document;
  let mounted = false;
  const homeCopy = {
    pt: { title: ["Dê play no", "inesperado."], active: "Descobrir", hint: "Escolha um estilo ou dê play para descobrir uma faixa.", kicker: n => `${n} estilos para explorar`, quick: "Por onde vamos?", subgenres: n => `${n} estilos`, journal: "Jornal Sonic" },
    en: { title: ["Find your", "next sound."], active: "Discover", hint: "Choose a style or press play to discover a track.", kicker: n => `${n} styles to explore`, quick: "Where shall we go?", subgenres: n => `${n} styles`, journal: "Sonic Journal" },
    es: { title: ["Escucha algo", "inesperado."], active: "Descubrir", hint: "Elige un estilo o dale al play para descubrir una pista.", kicker: n => `${n} estilos para explorar`, quick: "¿Por dónde vamos?", subgenres: n => `${n} estilos`, journal: "Diario Sonic" }
  };
  function enabled() {
    const html = doc?.documentElement;
    const location = root.location;
    if (!html || html.dataset.webAudience !== "true" || !/^https?:$/.test(location?.protocol || "")) return false;
    if (html.dataset.sonicNativeApp === "true" || html.classList.contains("sonic-ios-app") || html.classList.contains("app-store-mode")) return false;
    if (root.SONIC_SEARCH_APP_STORE_MODE || root.SONIC_SEARCH_IOS_APP || root.SONIC_SEARCH_SIMULATION || root.SonicReleaseFlags?.simulation || html.dataset.sonicSimulation === "true" || html.dataset.simulation === "true") return false;
    try { if (root.Capacitor?.isNativePlatform?.() || new URLSearchParams(location.search).has("iosApp")) return false; } catch (_) { return false; }
    return true;
  }
  const paths = {
    discover: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "m16 8-2.7 5.3L8 16l2.7-5.3L16 8Z"],
    library: ["M5 4v16M9 4v16M13 5l5-1 3 15-5 1-3-15Z"],
    djs: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 9l2 1m8 4 2 1"],
    news: ["M5 3h14v18H5zM8 7h8M8 11h3M8 15h8M8 18h8M14 10h2v3h-2z"],
    profile: ["M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 8 0 0 1 16 0v2"],
    speaker: ["M3 9v6h4l5 4V5L7 9H3Z", "M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14", "m16 10 5 5m0-5-5 5"],
    volume: ["M3 7h3m5 0h10M3 17h10m5 0h3", "M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"],
    arrow: ["M5 19 19 5M5 5h14v14"]
  };
  function navIcon(name) {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.6");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.classList.add("web-nav-icon");
    for (const value of paths[name] || []) {
      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", value);
      svg.append(path);
    }
    return svg;
  }
  function decorateNav() {
    doc.querySelectorAll("#appTabBar [data-primary-app-tab]").forEach(button => {
      if (button.querySelector(".web-nav-icon")) return;
      const label = doc.createElement("span");
      label.textContent = button.textContent.trim();
      button.replaceChildren(navIcon(button.dataset.appTabTarget), label);
    });
  }
  function refreshCopy() {
    if (!enabled()) return;
    const lang = String(doc.documentElement.lang || "pt").slice(0, 2);
    const copy = {
      pt: { dailyNewsTitle: "Jornal Sonic", profileLibraryTitle: "Biblioteca" },
      en: { dailyNewsTitle: "Sonic Journal", profileLibraryTitle: "Library" },
      es: { dailyNewsTitle: "Diario Sonic", profileLibraryTitle: "Biblioteca" }
    };
    for (const [id, text] of Object.entries(copy[lang] || copy.pt)) {
      const el = doc.getElementById(id);
      if (el) el.textContent = text;
    }
    const volume = doc.querySelector(".web-volume-menu > summary");
    if (volume) {
      volume.title = ({ pt: "Ajustar volume", en: "Adjust volume", es: "Ajustar volumen" })[lang] || "Volume";
      volume.setAttribute("aria-label", volume.title);
    }
    refreshHome();
  }
  function refreshHome() {
    if (!enabled()) return;
    const c = homeCopy[String(doc.documentElement.lang || "pt").slice(0, 2)] || homeCopy.pt;
    const card = doc.getElementById("topSwipeCard");
    const title = doc.getElementById("swipeHeroTitle");
    const empty = card?.classList.contains("is-empty");
    studio?.sync(empty);
    const titleParts = empty ? c.title : [c.active];
    if (title && (title.dataset.webHomeCopy !== titleParts.join("|") || title.textContent !== titleParts.join(""))) {
      title.replaceChildren(...titleParts.map((text, index) => {
        const span = doc.createElement("span");
        span.textContent = text;
        if (index) span.className = "discover-title-accent";
        return span;
      }));
      title.dataset.webHomeCopy = titleParts.join("|");
    }
    const hint = doc.getElementById("swipeHeroHint");
    if (hint && hint.textContent !== c.hint) hint.textContent = c.hint;
    const picker = doc.getElementById("webStylePicker");
    const count = picker?.__sonicStylePicker?.count;
    const kicker = doc.getElementById("swipeHeroKicker");
    if (kicker && count) kicker.textContent = c.kicker(count);
    const quickTitle = doc.getElementById("discoverQuickGenresTitle");
    if (quickTitle) quickTitle.textContent = c.quick;
    const category = doc.getElementById("webStyleCategory");
    doc.querySelectorAll("[data-quick-genre]").forEach(button => {
      const option = Array.from(category?.options || []).find(option => option.value === button.dataset.quickGenre);
      const summary = picker?.querySelector(`details[data-style-group="${button.dataset.quickGenre}"] > summary`);
      const label = button.querySelector(".discover-genre-tile__name");
      const detail = button.querySelector(".discover-genre-tile__count");
      if (label && option) label.textContent = option.textContent;
      if (detail && summary) detail.textContent = c.subgenres(summary.dataset.pickerCount);
      button.setAttribute("aria-pressed", String(category?.value === button.dataset.quickGenre));
      root.SonicStyleArt?.attach?.(button, button.dataset.quickGenre, true);
    });
  }
  // Use the local calendar date, including days with clock changes. The
  // stable id order keeps the same pick across translations and devices.
  function dailySubgenre(values, date = new Date()) {
    const ids = Array.from(new Set(values.filter(Boolean))).sort();
    if (!ids.length) return "";
    const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    // Step between families. A coprime stride visits every id exactly once.
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    let stride = Math.max(1, Math.round(ids.length * 0.382));
    while (gcd(ids.length, stride) !== 1) stride++;
    return ids[((day * stride) % ids.length + ids.length) % ids.length];
  }

  function mountDailySubgenre(section, category) {
    const select = doc.getElementById("style");
    if (!select || typeof root.chooseWebDiscoveryStyle !== "function") return;
    const button = doc.createElement("button");
    button.id = "dailySubgenre";
    button.type = "button";
    button.setAttribute("aria-controls", "topSwipeCard");
    button.innerHTML = '<span class="discover-photo-caption"><span class="daily-copy"><small></small><strong></strong></span><span class="daily-listen"></span></span>';
    const label = button.querySelector("small");
    const title = button.querySelector("strong");
    const listen = button.querySelector(".daily-listen");
    const copy = {
      pt: ["Sugestão do dia", "Ouvir"],
      en: ["Today’s pick", "Listen"],
      es: ["Sugerencia del día", "Escuchar"]
    };
    let timer;
    let coverDay;
    function update() {
      const now = new Date();
      const day = now.toDateString();
      if (coverDay && coverDay !== day) {
        refreshHome();
        for (const summary of doc.querySelectorAll("#webStylePicker details[data-style-group] > summary")) {
          root.SonicStyleArt?.attach?.(summary, summary.parentElement.dataset.styleGroup, true);
        }
      }
      coverDay = day;
      const options = Array.from(select.options).filter(o => o.value && !o.disabled && !o.parentElement?.disabled);
      const id = dailySubgenre(options.map(o => o.value), now);
      const option = options.find(o => o.value === id);
      button.hidden = !option;
      if (option) {
        const [name, action] = copy[doc.documentElement.lang.slice(0, 2)] || copy.pt;
        button.dataset.dailyStyle = id;
        label.textContent = name;
        title.textContent = option.textContent.trim();
        listen.textContent = action;
        root.SonicStyleArt?.attach?.(button, id);
      }
      root.clearTimeout(timer);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = root.setTimeout(update, midnight - now + 50);
    }
    button.addEventListener("click", async () => {
      if (button.disabled || !enabled() || root.discoveryActionBusy?.()) return;
      const id = button.dataset.dailyStyle;
      const card = doc.getElementById("topSwipeCard");
      button.disabled = true;
      try {
        if (category.value) {
          category.value = "";
          category.dispatchEvent(new root.Event("change", { bubbles: true }));
        }
        const chosen = await root.chooseWebDiscoveryStyle(id);
        if (chosen && select.value === id && card?.getClientRects().length &&
            [button, doc.body, card].includes(doc.activeElement)) {
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: "nearest", behavior: "instant" });
        }
      } finally {
        button.disabled = false;
      }
    });
    section.append(button);
    root.addEventListener("pageshow", update);
    root.addEventListener("sonic:language-changed", () => root.queueMicrotask(update));
    doc.addEventListener("visibilitychange", () => { if (!doc.hidden) update(); });
    update();
  }

  // Estúdio is a view over the current player. The transport never creates an
  // audio object or claims playback, and the existing gesture surface stays intact.
  let studio;
  function mountStudio(panel, head) {
    const card = doc.getElementById("topSwipeCard");
    const filters = doc.getElementById("discoverFiltersBtn");
    const next = doc.getElementById("topSwipeSurpriseBtn");
    const status = doc.getElementById("previewStatus");
    const preview = doc.getElementById("previewPanel");
    const play = doc.getElementById("previewPlayBtn");
    const actions = panel.querySelector(".swipe-hero-actions");
    const like = actions?.querySelector(".swipe-like-count-wrap");
    if (!card || !filters || !next || !preview || !status || !play || !like || studio) return;
    const tools = doc.createElement("div");
    tools.className = "studio-tools";
    const state = doc.createElement("span");
    tools.append(state);
    const styleLabel = doc.createElement("span");
    styleLabel.className = "studio-style-label";
    const equalizer = navIcon("volume");
    const wave = doc.createElement("div");
    wave.className = "studio-wave";
    // Decorative scale only. Position, elapsed time and duration come from the
    // promoted media element. No cross-origin audio analysis or animation loop.
    let bars = "";
    for (let i = 0; i < 136; i++) {
      const height = Math.round(5 + (0.5 + 0.5 * Math.sin(i * i * 13.13 + i)) *
        (14 + 16 * Math.sin(i * 0.18) ** 2 + 6 * Math.cos(i * 0.8)));
      bars += "M" + (1 + 4 * i) + " " + (44 - height) + "v" + (2 * height);
    }
    const scale = '<svg viewBox="0 0 544 88" preserveAspectRatio="none" aria-hidden="true"><path stroke="currentColor" stroke-width="2.6" d="' + bars + '"/></svg>';
    wave.innerHTML = '<div class="studio-scale">' + scale + scale +
      '<i></i><input class="studio-seek" type="range" min="0" max="1" step="0.1" value="0" disabled /></div>' +
      '<div class="studio-clock" aria-hidden="true"><span>00:00</span><b></b><span>--:--</span></div>';
    const seek = wave.querySelector("input");
    const clock = wave.lastElementChild;
    // Keep the original transport available, including platform-specific options.
    const native = doc.createElement("button");
    native.type = "button";
    native.className = "studio-native";
    native.setAttribute("aria-controls", "trackPreview");
    native.setAttribute("aria-expanded", "false");
    // Building hidden media controls for each standby costs a new
    // WebKit control tree on every vote. Retain the original HTML fallback
    // until the Studio transport is active. Once requested, keep the
    // browser controls ready across collapse, track swaps and retries.
    let nativeRequested = false;
    function transport(waveOnly) {
      const media = audio();
      const controlled = preview.dataset.studioTransport === "wave";
      if (waveOnly && !nativeRequested && media) {
        if (!controlled) preview.dataset.studioTransport = "wave";
        if (media.controls) media.controls = false;
      } else if (controlled) {
        delete preview.dataset.studioTransport;
        if (media && !media.controls) media.controls = true;
      }
    }
    native.addEventListener("click", () => {
      nativeRequested = true;
      transport(false);
      const open = preview.classList.toggle("studio-expanded");
      native.setAttribute("aria-expanded", String(open));
    });
    const strip = doc.createElement("div");
    strip.className = "studio-strip";
    strip.innerHTML = '<div class="studio-next" hidden><strong></strong><div></div></div>' +
      '<div class="studio-keys" aria-hidden="true"><kbd>←</kbd><span></span><kbd></kbd><span></span><kbd>→</kbd><span></span></div>';
    const upcoming = strip.firstElementChild;
    const shortcuts = strip.lastElementChild.children;
    // The app removes the swipe hint from chart previews, where voting
    // is disabled. Track that change independently of the playback state.
    function syncShortcuts() {
      if (!live) return;
      const votes = card.getAttribute("aria-describedby") === "topSwipeKeyboardHint";
      const keys = votes ? "ArrowLeft ArrowRight Escape Space" : "Space";
      if (card.getAttribute("aria-keyshortcuts") !== keys) card.setAttribute("aria-keyshortcuts", keys);
      for (const i of [0, 1, 4, 5]) shortcuts[i].hidden = !votes;
    }
    new root.MutationObserver(syncShortcuts).observe(card, { attributeFilter: ["aria-describedby"] });
    const audio = () => doc.getElementById("trackPreview");
    const time = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(Math.floor(n % 60)).padStart(2, "0");
    const label = (el, value) => { if (el.textContent !== value) el.textContent = value; };
    let live = false, words, currentKey, lastPosition = "";
    function draw(event) {
      if (!live) return;
      const media = audio();
      if (event && event.target !== media) return;
      const duration = media?.duration;
      const ready = Number.isFinite(duration) && duration > 0 && media.readyState >= 1 &&
        !media.error && media.dataset.previewTrackKey === currentKey;
      const position = ready ? Math.min(media.currentTime, duration) : 0;
      const disabled = !ready;
      if (seek.disabled !== disabled) seek.disabled = disabled;
      if (ready && Number(seek.max) !== duration) seek.max = String(duration);
      const now = time(position), end = ready ? time(duration) : "--:--";
      if (Math.abs(seek.valueAsNumber - position) > 0.05) seek.value = String(position);
      const percent = ready ? (100 * position / duration).toFixed(2) + "%" : "0%";
      if (percent !== lastPosition) {
        wave.firstElementChild.style.setProperty("--played", percent);
        lastPosition = percent;
      }
      if (clock.firstElementChild.textContent !== now || clock.lastElementChild.textContent !== end) {
        label(clock.firstElementChild, now);
        label(clock.lastElementChild, end);
        seek.setAttribute("aria-valuetext", now + " / " + end);
      }
    }
    function playback() {
      if (!live) return;
      const mode = play.dataset.playbackState || "ready";
      const direct = preview.dataset.directAudio === "true";
      const available = !preview.classList.contains("hidden");
      const showButton = available && !play.classList.contains("hidden");
      actions.classList.toggle("studio-no-play", !showButton);
      actions.classList.toggle("studio-direct", available && direct);
      transport(available && direct && showButton);
      native.hidden = !direct;
      label(state, showButton && mode === "playing" ? words.playing : showButton && mode === "loading" ? words.loading : words.current);
      if (showButton && direct && mode === "playing") play.setAttribute("aria-label", words.pause);
      else play.removeAttribute("aria-label");
      play.title = play.getAttribute("aria-label") || play.textContent;
      draw();
    }
    // Preloaded audio elements exchange roles. Observe the panel once, in
    // capture phase, and ignore events from standby or retired recordings.
    for (const name of ["timeupdate", "loadedmetadata", "durationchange", "emptied", "seeking", "playing", "error"]) {
      preview.addEventListener(name, draw, true);
    }
    seek.addEventListener("input", () => {
      const media = audio();
      if (seek.disabled || !media || media.dataset.previewTrackKey !== currentKey || !Number.isFinite(media.duration)) return;
      media.currentTime = Math.min(seek.valueAsNumber, media.duration);
      draw();
    });
    card.addEventListener("keydown", e => {
      if (e.target !== card || !live || e.defaultPrevented || e.key !== " " || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      if (!e.repeat && !play.disabled && !actions.classList.contains("studio-no-play")) play.click();
    });
    const statusObserver = new root.MutationObserver(playback);
    statusObserver.observe(play, { attributeFilter: ["class", "data-playback-state"] });
    statusObserver.observe(preview, { attributeFilter: ["class", "data-direct-audio"] });
    const wide = root.matchMedia("(min-width: 961px)");
    function reset() {
      const key = card.dataset.swipeTrackKey;
      if (key === currentKey) return;
      currentKey = key;
      const title = doc.getElementById("topSwipeTitle");
      const text = title.textContent;
      title.title = text;
      title.dataset.size = text.length > 33 ? "long" : text.length > 15 ? "medium" : "short";
      const artist = doc.getElementById("topSwipeMeta");
      artist.title = artist.textContent;
      if (!upcoming.hidden) upcoming.hidden = true;
      draw();
    }
    new root.MutationObserver(reset).observe(card, { attributeFilter: ["data-swipe-track-key"] });
    const copy = {
      pt: {
        playing: "Tocando agora", loading: "Carregando", current: "Faixa atual", pause: "Pausar",
        styles: "Estilos", seek: "Posição da prévia", upcoming: "Na sequência",
        space: "Espaço", toggle: "Play / pausa", skip: "Outra faixa",
        hint: "Sugestões que podem mudar com sua escolha", native: "Controles do navegador"
      },
      en: {
        playing: "Now playing", loading: "Loading", current: "Current track", pause: "Pause",
        styles: "Styles", seek: "Preview position", upcoming: "Up next",
        space: "Space", toggle: "Play / pause", skip: "Another track",
        hint: "Suggestions may change with your choice", native: "Browser controls"
      },
      es: {
        playing: "Sonando", loading: "Cargando", current: "Pista actual", pause: "Pausar",
        styles: "Estilos", seek: "Posición del avance", upcoming: "A continuación",
        space: "Espacio", toggle: "Reproducir / pausar", skip: "Otra pista",
        hint: "Las sugerencias pueden cambiar con tu elección", native: "Controles del navegador"
      }
    };
    function sync(empty) {
      words = copy[doc.documentElement.lang.slice(0, 2)] || copy.en;
      const active = !empty;
      if (live !== active) {
        live = active;
        panel.classList.toggle("studio-live", live);
        if (live) {
          filters.append(equalizer, styleLabel);
          tools.append(next, filters);
          card.before(tools);
          actions.prepend(wave);
          like.before(play);
          actions.after(strip);
          status.after(native);
          syncShortcuts();
        } else {
          styleLabel.remove();
          equalizer.remove();
          head.append(filters);
          next.removeAttribute("title");
          like.before(next);
          (audio() || status).after(play);
          play.removeAttribute("aria-label");
          transport(false);
          native.remove();
          tools.remove();
          wave.remove();
          strip.remove();
          card.removeAttribute("aria-keyshortcuts");
        }
      }
      if (!live) return;
      reset();
      label(styleLabel, words.styles);
      label(native, words.native);
      seek.setAttribute("aria-label", words.seek);
      label(upcoming.firstElementChild, words.upcoming);
      upcoming.title = words.hint;
      label(shortcuts[1], doc.getElementById("topSwipePassBtn").textContent);
      label(shortcuts[2], words.space);
      label(shortcuts[3], words.toggle);
      label(shortcuts[5], doc.getElementById("topSwipeLikeBtn").textContent);
      next.title = words.skip;
      playback();
    }
    function showCandidates(key, rows, covers) {
      if (!live || !wide.matches || !key || key !== currentKey) return;
      const items = [];
      for (const { track, url } of rows) {
        if (items.length === 2) break;
        const title = track.catalogMetadata?.recording_title || track.song;
        if (!title || !track.artist) continue;
        const item = doc.createElement("div");
        const name = doc.createElement("span");
        const by = doc.createElement("small");
        name.textContent = title;
        by.textContent = track.artist;
        // Reuse the preloader's node. Do not initiate any new cover requests.
        const cover = url && covers.get(url);
        if (cover && !items.some(row => row.contains(cover))) {
          cover.alt = "";
          if (!cover.complete) cover.addEventListener("error", () => cover.remove(), { once: true });
          item.append(cover);
        }
        item.append(name, by);
        items.push(item);
      }
      upcoming.lastElementChild.replaceChildren(...items);
      upcoming.hidden = !items.length;
    }
    studio = { sync, showCandidates };
  }

  function mountDiscoveryHome() {
    if (!enabled()) return;
    const panel = doc.getElementById("swipeStartPanel");
    const head = panel?.querySelector(".swipe-start-head");
    const picker = doc.getElementById("webStylePicker");
    const category = doc.getElementById("webStyleCategory");
    if (!head || !picker || !category || doc.getElementById("discoverQuickGenres")) return;
    const art = doc.createElement("div");
    art.className = "discover-signal-art";
    art.setAttribute("aria-hidden", "true");
    art.innerHTML = '<svg viewBox="0 0 320 320" fill="none"><rect class="signal-sleeve" x="54" y="54" width="212" height="212" rx="12" transform="rotate(-13 160 160)"/><circle class="signal-disc" cx="160" cy="160" r="126"/><g class="signal-grooves">' + [114,103,92,81,70,59].map(r => `<circle cx="160" cy="160" r="${r}"/>`).join("") + '</g><path class="signal-shine" d="M73 102a105 105 0 0 1 75-47m24 210a105 105 0 0 0 75-47"/><circle class="signal-label" cx="160" cy="160" r="40"/><path class="signal-wave" d="M141 161v-9m9 20v-33m10 42v-50m10 40v-27m9 18v-11"/><circle cx="160" cy="160" r="3" fill="#102b39"/></svg>';
    head.append(art);
    mountStudio(panel, head);
    const section = doc.createElement("section");
    section.id = "discoverQuickGenres";
    section.className = "discover-quick-genres";
    section.setAttribute("aria-labelledby", "discoverQuickGenresTitle");
    const title = doc.createElement("h4");
    title.id = "discoverQuickGenresTitle";
    const choices = doc.createElement("div");
    choices.className = "discover-genre-tiles";
    for (const id of ["psytrance", "techno", "house", "hip_hop_rap", "reggae_dub", "rock_wave"]) {
      if (!Array.from(category.options).some(option => option.value === id)) continue;
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "discover-genre-tile";
      button.dataset.quickGenre = id;
      button.setAttribute("aria-controls", "discoverStyleBrowse");
      button.innerHTML = '<span class="discover-photo-caption"><span class="discover-genre-tile__name"></span><span class="discover-genre-tile__count"></span><span class="discover-genre-tile__arrow" aria-hidden="true"></span></span>';
      button.querySelector(".discover-genre-tile__arrow").append(navIcon("arrow"));
      button.addEventListener("click", () => {
        const search = doc.getElementById("discoverGenreSearch");
        if (search) { search.value = ""; search.dispatchEvent(new root.Event("input", { bubbles: true })); }
        category.value = id;
        category.dispatchEvent(new root.Event("change", { bubbles: true }));
        root.requestAnimationFrame(() => {
          const group = picker.querySelector(`details[data-style-group="${id}"]`);
          if (group) group.open = true;
          group?.querySelector("summary")?.focus({ preventScroll: true });
          group?.scrollIntoView({ block: "start", behavior: "instant" });
        });
        refreshHome();
      });
      choices.append(button);
    }
    mountDailySubgenre(section, category);
    section.append(title, choices);
    const phone = root.matchMedia?.("(max-width: 760px)");
    const browser = doc.getElementById("discoverGenreBrowser");
    // Reuse the real search field and picker. Phones put search before genres;
    // wide screens retain the existing editorial arrangement.
    const placeGenres = () => {
      if (phone?.matches && browser?.parentElement === picker) browser.after(section);
      else picker.before(section);
      picker.querySelectorAll("details[data-style-group]").forEach(group => {
        group.open = !phone?.matches || group.dataset.styleGroup === category.value;
      });
    };
    placeGenres();
    phone?.addEventListener?.("change", placeGenres);
    const search = doc.getElementById("discoverGenreSearch");
    const syncSearch = () => { section.hidden = Boolean(search?.value.trim()); };
    search?.addEventListener("input", syncSearch);
    // Escape is cleared by the app's ancestor key handler. Wait for the whole
    // event dispatch, rather than a microtask that WebKit can run mid-bubble.
    search?.addEventListener("keydown", event => {
      if (event.key === "Escape") root.setTimeout(syncSearch, 0);
    });
    doc.getElementById("discoverGenreClear")?.addEventListener("click", () => root.setTimeout(syncSearch, 0));
    syncSearch();
    category.addEventListener("change", () => {
      if (category.value) {
        const group = picker.querySelector(`details[data-style-group="${category.value}"]`);
        if (group) group.open = true;
      }
      refreshHome();
    });
    const card = doc.getElementById("topSwipeCard");
    if (card) {
      // Dragging, voting and player state change classes on every track. The
      // home copy depends only on whether there is a card.
      let empty = card.classList.contains("is-empty");
      new root.MutationObserver(() => {
        const next = card.classList.contains("is-empty");
        if (next === empty) return;
        empty = next;
        refreshHome();
      }).observe(card, { attributes: true, attributeFilter: ["class"] });
    }
    // Picker translations are scheduled after the shared language event.
    root.addEventListener("sonic:language-changed", () => root.queueMicrotask(refreshHome));
    root.addEventListener("sonic:profile-changed", () => root.queueMicrotask(refreshHome));
    refreshHome();
  }
  function mount() {
    if (mounted || !enabled()) return false;
    const hero = doc.querySelector("#appContent > .hero");
    const nav = doc.getElementById("appTabBar");
    if (!hero || !nav) return false;
    mounted = true;
    doc.documentElement.classList.add("sonic-web-refresh");
    if (root.CSS?.supports?.("-webkit-touch-callout", "none")) doc.documentElement.classList.add("ios-swipe-surface");
    doc.documentElement.dataset.webVisualVersion = "20261220studio53b";
    const actions = hero.querySelector(".hero-actions");
    hero.insertBefore(nav, actions || null);
    const volumeControl = doc.getElementById("audioVolumeControl");
    if (actions && volumeControl) {
      doc.querySelector("#audioToggleBtn .audio-toggle-bars")?.replaceWith(navIcon("speaker"));
      const menu = doc.createElement("details");
      menu.className = "web-volume-menu";
      const summary = doc.createElement("summary");
      summary.setAttribute("aria-label", "Volume");
      summary.append(navIcon("volume"));
      menu.append(summary, volumeControl);
      actions.append(menu);
      const slider = volumeControl.querySelector('input[type="range"]');
      // Mirror the native range; all audio state stays with the existing player.
      if (slider) {
        const paintVolume = () => {
          const level = slider.value + "%";
          if (summary.style.getPropertyValue("--studio-level") !== level) {
            summary.style.setProperty("--studio-level", level);
          }
        };
        paintVolume();
        new MutationObserver(paintVolume).observe(slider, { attributeFilter: ["aria-valuenow"] });
      }
      // WebKit may skip a native range during Tab navigation. Bridge just
      // this pair and let the browser decide where focus goes on either side.
      menu.addEventListener("keydown", event => {
        if (!menu.open || event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
        if (!slider || slider.disabled) return;
        if (event.target === summary && !event.shiftKey) slider.focus({ preventScroll: true });
        else if (event.target === slider && event.shiftKey) summary.focus({ preventScroll: true });
        else {
          // Let native Tab move focus before hiding the focused slider.
          root.requestAnimationFrame(() => {
            if (menu.open && !menu.contains(doc.activeElement)) menu.open = false;
          });
          return;
        }
        if (doc.activeElement !== event.target) event.preventDefault();
      });
      doc.addEventListener("click", event => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
      doc.addEventListener("keydown", event => {
        if (event.key !== "Escape" || event.isComposing || !menu.open) return;
        menu.open = false;
        summary.focus({ preventScroll: true });
        event.preventDefault();
      });
    }
    decorateNav();
    const observer = new MutationObserver(() => {
      observer.disconnect();
      decorateNav();
      observer.observe(nav, { childList: true, subtree: true });
    });
    observer.observe(nav, { childList: true, subtree: true });
    root.addEventListener("sonic:language-changed", refreshCopy);
    refreshCopy();
    return true;
  }
  root.SonicWebRefresh = { enabled, mount, refreshCopy, mountDiscoveryHome, dailySubgenre,
    showCandidates: (key, rows, covers) => studio?.showCandidates(key, rows, covers) };
})(typeof window !== "undefined" ? window : globalThis);
