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
    doc.documentElement.dataset.webVisualVersion = "20261214iphone3";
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
      doc.addEventListener("click", event => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
      doc.addEventListener("keydown", event => { if (event.key === "Escape" && menu.open) { menu.open = false; summary.focus(); event.preventDefault(); } });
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
  root.SonicWebRefresh = { enabled, mount, refreshCopy, mountDiscoveryHome, dailySubgenre };
})(typeof window !== "undefined" ? window : globalThis);
