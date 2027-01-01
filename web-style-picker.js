(function (root) {
  "use strict";
  const copy = {
    pt: { title: "Estilos e subgêneros", hint: "Escolha uma direção para a próxima faixa.", search: "Buscar estilo ou subgênero", placeholder: "Ex.: Tech House", category: "Gênero", all: "Todos", empty: "Nenhum estilo encontrado. Tente outra busca ou gênero.", clear: "Limpar", failed: "Não foi possível buscar a próxima faixa. Tente novamente.", count: (n, total) => `${n} de ${total} estilos`, selected: name => `Selecionado: ${name}` },
    en: { title: "Styles and subgenres", hint: "Choose a direction for your next track.", search: "Search styles and subgenres", placeholder: "E.g. Tech House", category: "Genre", all: "All", empty: "No styles found. Try another search or genre.", clear: "Clear", failed: "Could not find the next track. Please try again.", count: (n, total) => `${n} of ${total} styles`, selected: name => `Selected: ${name}` },
    es: { title: "Estilos y subgéneros", hint: "Elige una dirección para la próxima pista.", search: "Buscar estilo o subgénero", placeholder: "Ej.: Tech House", category: "Género", all: "Todos", empty: "No se encontraron estilos. Prueba otra búsqueda o género.", clear: "Borrar", failed: "No se pudo buscar la próxima pista. Inténtalo de nuevo.", count: (n, total) => `${n} de ${total} estilos`, selected: name => `Seleccionado: ${name}` }
  };
  // Release tags have a separate manual player. They must never be sent
  // through the automatic preview queue or counted as automatic coverage.
  const releaseStyles = Object.freeze({
    atmospheric_techno: "Atmospheric Techno", classic_trance: "Classic Trance",
    psytechno: "Psytechno", synthpop: "Synthpop", disco: "Disco", grime: "Grime",
    hyperpop: "Hyperpop", drone: "Drone", industrial: "Industrial"
  });
  const releaseKey = value => value.toLowerCase().replace(/[\s_-]+/g, "");
  function webEnabled(doc = root.document) {
    const html = doc?.documentElement;
    if (html?.dataset?.webAudience !== "true" || html.dataset.sonicNativeApp === "true" ||
        html.classList?.contains("sonic-ios-app") || html.classList?.contains("app-store-mode") ||
        root.SONIC_SEARCH_APP_STORE_MODE || root.SONIC_SEARCH_IOS_APP || html.dataset.sonicSimulation === "true" || html.dataset.simulation === "true" ||
        root.SonicReleaseFlags?.simulation || root.SONIC_SEARCH_SIMULATION ||
        !/^https?:$/.test(root.location?.protocol || "")) return false;
    try {
      if (new URLSearchParams(root.location.search).has("iosApp")) return false;
      if (root.Capacitor?.isNativePlatform?.()) return false;
    } catch (_) { return false; }
    return true;
  }
  function readCatalog(select) {
    return Array.from(select?.querySelectorAll?.("optgroup") || []).map(group => ({
      id: group.dataset.webGenreGroup || (group.dataset.webRockWave ? "rock_wave" : group.querySelector("option")?.value || ""),
      name: group.label,
      element: group,
      options: Array.from(group.querySelectorAll("option")).filter(option => option.value)
    })).filter(group => group.id && group.options.length);
  }
  function mount(adapter = {}) {
    const doc = root.document;
    if (!webEnabled(doc) || (adapter.enabled && !adapter.enabled())) return null;
    const existing = doc.getElementById("webStylePicker");
    if (existing?.__sonicStylePicker) return existing.__sonicStylePicker;
    const select = doc.getElementById("style");
    const browser = doc.getElementById("discoverGenreBrowser");
    const search = doc.getElementById("discoverGenreSearch");
    const results = doc.getElementById("discoverGenreResults");
    const shortcuts = doc.getElementById("discoverStyleShortcuts");
    const browse = doc.getElementById("discoverStyleBrowse");
    const groupsElement = shortcuts?.querySelector(".discover-style-groups");
    const catalog = readCatalog(select);
    const originalButtons = new Map(Array.from(doc.querySelectorAll("#discoverRockShortcuts button[data-style],#discoverStyleShortcuts button[data-style]"))
      .map(button => [button.dataset.style, button]));
    const total = catalog.reduce((count, group) => count + group.options.length, 0);
    if (!browser || !search || !results || !browse || !groupsElement || !total ||
        catalog.some(group => group.options.some(option => !originalButtons.has(option.value)))) return null;

    const element = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const picker = element("section", "web-style-picker");
    picker.id = "webStylePicker";
    picker.setAttribute("aria-labelledby", "webStylePickerTitle");
    const header = element("div", "web-style-picker__head");
    const title = element("h3"); title.id = "webStylePickerTitle";
    const hint = element("p"); hint.id = "webStylePickerHint";
    header.append(title, hint);
    browser.before(picker);
    picker.append(header, browser, shortcuts);
    const field = browser.querySelector(".discover-genre-field");
    const searchLabel = doc.getElementById("discoverGenreLabel");
    const toolbar = element("div", "web-style-picker__toolbar");
    const searchField = element("div", "web-style-picker__search");
    if (searchLabel) searchField.append(searchLabel);
    if (field) searchField.append(field);
    const categoryField = element("div", "web-style-picker__category");
    const categoryLabel = element("label"); categoryLabel.htmlFor = "webStyleCategory";
    const category = element("select"); category.id = "webStyleCategory";
    category.setAttribute("aria-controls", "discoverStyleBrowse discoverGenreResults");
    categoryField.append(categoryLabel, category);
    toolbar.append(searchField, categoryField);
    browser.prepend(toolbar);
    search.setAttribute("aria-describedby", "discoverGenreStatus");
    search.setAttribute("aria-controls", "discoverStyleBrowse discoverGenreResults");
    const status = doc.getElementById("discoverGenreStatus");
    const independent = element("button", "independent-open");
    independent.id = "independentOpen";
    independent.type = "button";
    independent.setAttribute("aria-haspopup", "dialog");
    const independentTitle = element("strong");
    const independentHint = element("span");
    independent.append(independentTitle, independentHint);
    toolbar.after(independent);
    let independentDialog, opening = false;
    independent.addEventListener("click", async () => {
      if (opening || destroyed || !webEnabled() || adapter.busy?.()) return;
      opening = true;
      independent.setAttribute("aria-busy", "true");
      const requested = independent.dataset.release || select.value;
      try {
        const { createIndependentDialog } = await import("./web-independent.mjs?v=20270101busca1");
        if (destroyed || !webEnabled() || !independent.getClientRects().length) return;
        independentDialog ||= createIndependentDialog(select, releaseStyles);
        independentDialog.open(requested, language());
      } catch {
        if (status) status.textContent = c().failed;
      } finally {
        opening = false;
        independent.removeAttribute("aria-busy");
      }
    });
    const selected = element("p", "web-style-picker__selected");
    selected.id = "webStylePickerSelected";
    if (status) status.after(selected);
    const styleGroup = new Map();
    for (const group of catalog) {
      for (const option of group.options) styleGroup.set(option.value, group.id);
      let details = groupsElement.querySelector(`details[data-style-group="${group.id}"]`);
      if (!details) {
        details = element("details"); details.dataset.styleGroup = group.id;
        details.append(element("summary"), element("div", "discover-style-group-options discover-shortcut-options"));
      }
      details.removeAttribute("name");
      details.open = true;
      details.classList.add("web-style-picker__group");
      const summary = details.querySelector("summary");
      summary.dataset.pickerCount = String(group.options.length);
      const choices = details.querySelector(".discover-style-group-options");
      for (const option of group.options) {
        const button = originalButtons.get(option.value);
        button.dataset.webPickerStyle = option.value;
        choices.append(button);
      }
      group.details = details; group.summary = summary;
      groupsElement.append(details);
    }
    // Keep the app's real buttons and maps; remove only their now-empty shelves.
    const rockShelf = doc.getElementById("discoverRockShortcuts");
    if (rockShelf) rockShelf.hidden = true;
    const featured = shortcuts.querySelector(".discover-style-featured");
    if (featured) featured.hidden = true;
    const oldTitle = doc.getElementById("discoverStyleTitle");
    if (oldTitle) oldTitle.hidden = true;
    const oldSummary = browse.querySelector(":scope > summary");
    if (oldSummary) oldSummary.hidden = true;
    browse.open = true; browser.hidden = false; shortcuts.hidden = false;
    let pending = false, scheduled = false, destroyed = false, failed = false, interaction = 0;
    const language = () => copy[adapter.language?.()] ? adapter.language() : "pt";
    const c = () => copy[language()];
    const attribute = (node, name, value) => { if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value)); };
    function render() {
      if (destroyed) return;
      const text = c();
      title.textContent = text.title; hint.textContent = text.hint;
      if (searchLabel) searchLabel.textContent = text.search;
      search.placeholder = text.placeholder; categoryLabel.textContent = text.category;
      const groupValue = category.value;
      const groupNames = catalog.map(group => ({ id: group.id, name: group.element.label }));
      const categorySignature = JSON.stringify([text.all, ...groupNames]);
      if (category.dataset.signature !== categorySignature) {
        category.replaceChildren(new root.Option(text.all, ""), ...groupNames.map(group => new root.Option(group.name, group.id)));
        category.value = groupNames.some(group => group.id === groupValue) ? groupValue : "";
        category.dataset.signature = categorySignature;
      }
      const query = search.value.trim();
      let count = 0;
      for (const group of catalog) {
        const inCategory = !category.value || category.value === group.id;
        group.details.hidden = Boolean(query) || !inCategory;
        if (!query && inCategory) count += group.options.length;
        if (group.summary.textContent !== group.element.label) group.summary.textContent = group.element.label;
        if (!group.summary.firstElementChild) root.SonicStyleArt?.attach?.(group.summary, group.id, true);
      }
      if (query) {
        for (const button of results.querySelectorAll("button[data-discover-style]")) {
          button.hidden = Boolean(category.value && styleGroup.get(button.dataset.discoverStyle) !== category.value);
          if (!button.hidden) count++;
        }
        results.hidden = count === 0;
      } else results.hidden = true;
      shortcuts.hidden = Boolean(query);
      const key = releaseKey(query);
      const release = !category.value && key && Object.keys(releaseStyles).find(id => releaseKey(id) === key);
      const online = { pt: "Requer internet", en: "Internet required", es: "Requiere internet" }[language()];
      independent.dataset.release = release || "";
      independentTitle.textContent = release ? releaseStyles[release] : "Bandcamp + SoundCloud";
      independentHint.textContent = release ? "Bandcamp · " + online : online;
      if (status) status.textContent = failed ? text.failed : count ? text.count(count, total) : release ? "" : text.empty;
      const clear = doc.getElementById("discoverGenreClear");
      if (clear) { clear.textContent = text.clear; clear.setAttribute("aria-label", text.clear); clear.hidden = !query; }
      const selectedValue = select.value;
      const selectedOption = selectedValue ? select.options[select.selectedIndex] : null;
      selected.hidden = !selectedOption;
      selected.textContent = selectedOption ? text.selected(selectedOption.textContent.trim()) : "";
      const busy = pending || Boolean(adapter.busy?.());
      for (const button of [...originalButtons.values(), ...results.querySelectorAll("button[data-discover-style]")]) {
        // Localization replaces shortcut text and search creates new buttons.
        // Only decorate text-only nodes, leaving loaded and failed photos alone.
        const style = button.dataset.style || button.dataset.discoverStyle;
        if (!button.firstElementChild) root.SonicStyleArt?.attach?.(button, style);
        attribute(button, "aria-pressed", style === selectedValue);
        attribute(button, "aria-disabled", busy);
      }
      attribute(picker, "aria-busy", busy);
      // The list is now in sync. Do not render all buttons a second time
      // in response to our own aria-pressed/disabled changes.
      observer.takeRecords?.();
    }
    function schedule() {
      if (scheduled || destroyed) return;
      scheduled = true;
      root.queueMicrotask(() => { scheduled = false; render(); });
    }
    async function choose(event) {
      const button = event.target.closest?.("button[data-style],button[data-discover-style]");
      if (!button || !picker.contains(button)) return;
      // Route exactly once through the existing recommendation action. The old
      // shortcut listener would clear the listener's other preference controls.
      event.preventDefault(); event.stopImmediatePropagation();
      if (button.closest("[hidden]") || pending || adapter.busy?.() || button.getAttribute("aria-disabled") === "true") return;
      const style = button.dataset.style || button.dataset.discoverStyle;
      if (!originalButtons.has(style) || !webEnabled(doc) || (adapter.enabled && !adapter.enabled())) return;
      pending = true; failed = false; render();
      const choiceInteraction = interaction;
      const choiceFocus = doc.activeElement;
      try {
        if (adapter.choose) {
          const chosen = await adapter.choose(style);
          const card = doc.getElementById("topSwipeCard");
          // A choice near the end of the full list must reveal its result.
          // Keep a newer tab or a newer preference choice in control.
          if (chosen === true && interaction === choiceInteraction && select.value === style && card?.getClientRects().length &&
              (doc.activeElement === choiceFocus || doc.activeElement === button || doc.activeElement === doc.body || doc.activeElement === card)) {
            card.focus({ preventScroll: true });
            card.scrollIntoView({ block: "nearest", behavior: "instant" });
          }
        }
        else {
          select.value = style;
          select.dispatchEvent(new root.Event("change", { bubbles: true }));
          doc.getElementById("topSwipeSurpriseBtn")?.click();
        }
      } catch (_) { failed = true; }
      finally { pending = false; render(); }
    }
    picker.addEventListener("click", choose, true);
    const searchKeydown = event => {
      if (event.isComposing || event.target !== search || !["ArrowDown", "Enter"].includes(event.key)) return;
      // The app's default search handler sees the global result list. Respect
      // the category here so a hidden first result cannot receive Enter.
      event.preventDefault(); event.stopPropagation();
      if (pending || adapter.busy?.()) return;
      const matches = Array.from(results.querySelectorAll("button[data-discover-style]")).filter(button => !button.hidden && !results.hidden);
      if (independent.dataset.release && !matches.length) {
        independent.focus();
        if (event.key === "Enter") independent.click();
        return;
      }
      if (!matches.length) return;
      matches[0].focus();
      if (event.key === "Enter" && matches.length === 1) matches[0].click();
    };
    picker.addEventListener("keydown", searchKeydown, true);
    const categoryChanged = () => {
      interaction++; failed = false;
      for (const group of catalog) if (!category.value || group.id === category.value) group.details.open = true;
      render();
    };
    category.addEventListener("change", categoryChanged);
    const searchChanged = () => { interaction++; failed = false; schedule(); };
    search.addEventListener("input", searchChanged);
    const clearSearch = doc.getElementById("discoverGenreClear");
    clearSearch?.addEventListener("click", searchChanged);
    select.addEventListener("change", schedule);
    const keepListVisible = () => { if (!browse.open) browse.open = true; };
    browse.addEventListener("toggle", keepListVisible);
    const observer = new root.MutationObserver(schedule);
    observer.observe(select, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["label"] });
    observer.observe(shortcuts, { subtree: true, attributes: true, attributeFilter: ["aria-disabled", "aria-pressed"] });
    observer.observe(results, { childList: true });
    const languageChanged = () => schedule();
    const profileChanged = () => { search.value = ""; category.value = ""; search.dispatchEvent(new root.Event("input", { bubbles: true })); schedule(); };
    root.addEventListener("sonic:language-changed", languageChanged);
    root.addEventListener("sonic:profile-changed", profileChanged);
    const controller = { render, count: total, destroy() {
      independentDialog?.destroy();
      independent.remove();
      destroyed = true; observer.disconnect(); picker.removeEventListener("click", choose, true); picker.removeEventListener("keydown", searchKeydown, true);
      browse.removeEventListener("toggle", keepListVisible); category.removeEventListener("change", categoryChanged);
      search.removeEventListener("input", searchChanged); select.removeEventListener("change", schedule);
      clearSearch?.removeEventListener("click", searchChanged);
      root.removeEventListener("sonic:language-changed", languageChanged); root.removeEventListener("sonic:profile-changed", profileChanged);
    } };
    picker.__sonicStylePicker = controller;
    render();
    return controller;
  }
  const api = { copy, webEnabled, readCatalog, mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SonicWebStylePicker = api;
})(typeof window !== "undefined" ? window : globalThis);
