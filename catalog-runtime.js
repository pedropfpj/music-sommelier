(function installSonicCatalogRuntime(globalScope) {
  "use strict";

  const BASE_PATH = "data/runtime-catalog-v1";
  const VERSION = "20261218discovery47";
  const REQUEST_TIMEOUT_MS = 6000;
  let manifestPromise = null;
  let corePromise = null;
  const stylePromises = new Map();

  function normalizeStyle(value = "") {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  async function fetchJson(relativePath) {
    const separator = relativePath.includes("?") ? "&" : "?";
    // A hanging shared fetch would otherwise trap every later tap. Keep the
    // deadline through body consumption, including a stalled mobile response.
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const deadline = controller && setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${relativePath}${separator}v=${VERSION}`, {
        cache: "force-cache", signal: controller?.signal
      });
      if (!response.ok) throw new Error(`runtime_catalog_${response.status}`);
      return await response.json();
    } finally {
      if (controller) clearTimeout(deadline);
    }
  }

  function loadManifest() {
    if (!manifestPromise) {
      manifestPromise = fetchJson(`${BASE_PATH}/manifest.json`).catch((error) => {
        manifestPromise = null;
        throw error;
      });
    }
    return manifestPromise;
  }

  function loadCore() {
    if (!corePromise) {
      corePromise = loadManifest()
        .then((manifest) => fetchJson(`${BASE_PATH}/${manifest.core || "core.json"}`))
        .then((rows) => {
          if (!Array.isArray(rows) || !rows.length) throw new Error("runtime_catalog_empty_core");
          return rows;
        })
        .catch((error) => {
          corePromise = null;
          throw error;
        });
    }
    return corePromise;
  }

  function loadStyle(style = "") {
    const key = normalizeStyle(style);
    if (!key) return Promise.resolve([]);
    if (!stylePromises.has(key)) {
      const promise = loadManifest()
        .then((manifest) => {
          const relativePath = manifest?.styles?.[key];
          return relativePath ? fetchJson(`${BASE_PATH}/${relativePath}`) : [];
        })
        .then((rows) => {
          if (!Array.isArray(rows) || !rows.length) stylePromises.delete(key);
          return Array.isArray(rows) ? rows : [];
        })
        .catch((error) => {
          stylePromises.delete(key);
          throw error;
        });
      stylePromises.set(key, promise);
    }
    return stylePromises.get(key);
  }

  globalScope.SonicCatalogRuntime = Object.freeze({
    version: VERSION,
    normalizeStyle,
    loadCore,
    loadStyle
  });
})(window);
