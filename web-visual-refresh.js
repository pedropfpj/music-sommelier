(function (root) {
  "use strict";
  const doc = root.document;
  let mounted = false;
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
    volume: ["M3 9v6h4l5 4V5L7 9H3ZM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"]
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
      pt: { swipeHeroTitle: "Seu próximo som.", dailyNewsTitle: "Jornal", profileLibraryTitle: "Biblioteca" },
      en: { swipeHeroTitle: "Your next discovery.", dailyNewsTitle: "Journal", profileLibraryTitle: "Library" },
      es: { swipeHeroTitle: "Tu próximo sonido.", dailyNewsTitle: "Diario", profileLibraryTitle: "Biblioteca" }
    };
    for (const [id, text] of Object.entries(copy[lang] || copy.pt)) {
      const el = doc.getElementById(id);
      if (el) el.textContent = text;
    }
    const volume = doc.querySelector(".web-volume-menu > summary");
    if (volume) volume.setAttribute("aria-label", doc.getElementById("audioVolumeLabel")?.textContent || "Volume");
  }
  function mount() {
    if (mounted || !enabled()) return false;
    const hero = doc.querySelector("#appContent > .hero");
    const nav = doc.getElementById("appTabBar");
    if (!hero || !nav) return false;
    mounted = true;
    doc.documentElement.classList.add("sonic-web-refresh");
    doc.documentElement.dataset.webVisualVersion = "20261209graphite3";
    const actions = hero.querySelector(".hero-actions");
    hero.insertBefore(nav, actions || null);
    const volumeControl = doc.getElementById("audioVolumeControl");
    if (actions && volumeControl) {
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
  root.SonicWebRefresh = { enabled, mount, refreshCopy };
})(typeof window !== "undefined" ? window : globalThis);
