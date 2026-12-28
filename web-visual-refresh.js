(function (root) {
  "use strict";
  const doc = root.document;
  let mounted = false;
  const homeCopy = {
    pt: { title: ["Dê play no", "inesperado."], active: "Descobrir", hint: "Deslize para a direita para curtir ou para a esquerda para passar.", kicker: n => `${n} estilos para explorar`, quick: "Por onde vamos?", subgenres: n => `${n} estilos`, journal: "Jornal Sonic" },
    en: { title: ["Find your", "next sound."], active: "Discover", hint: "Swipe right to like a track or left to pass.", kicker: n => `${n} styles to explore`, quick: "Where shall we go?", subgenres: n => `${n} styles`, journal: "Sonic Journal" },
    es: { title: ["Escucha algo", "inesperado."], active: "Descubrir", hint: "Desliza a la derecha para dar me gusta o a la izquierda para pasar.", kicker: n => `${n} estilos para explorar`, quick: "¿Por dónde vamos?", subgenres: n => `${n} estilos`, journal: "Diario Sonic" }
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
    dice: ["M4 6.5 15.5 3a2 2 0 0 1 2.5 1.3l3 11.2a2 2 0 0 1-1.4 2.5L8 21a2 2 0 0 1-2.4-1.4L2.5 9A2 2 0 0 1 4 6.5Z", "M7 9h.25m5.9-1.7h.25m-1.6 4.6h.25M9 16.6h.25m6-1.7h.25"],
    discover: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "m16 8-2.7 5.3L8 16l2.7-5.3L16 8Z"],
    library: ["M5 4v16M9 4v16M13 5l5-1 3 15-5 1-3-15Z"],
    tv: ["M2 5h20v13H2ZM9 21h6", "M10 9l5 2.5-5 2.5Z"],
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

  // Tap a copy only when this recording permits it. Never change src/CORS,
  // open a mic, connect to speakers or bind the player to a Web Audio graph.
  function previewSpectrum(media) {
    const capture = media.captureStream || media.mozCaptureStream;
    if (!capture || !media.currentSrc || media.srcObject || media.mediaKeys) return null;
    let stream, source;
    function release() {
      source?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
    }
    try {
      if (!media.crossOrigin && new URL(media.currentSrc).origin !== root.location.origin) return null;
      const context = root.studioWaveContext?.();
      if (!context) return null;
      stream = capture.call(media);
      const channel = stream.getAudioTracks()[0];
      if (!channel || channel.readyState !== "live") { release(); return null; }
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.68;
      source = context.createMediaStreamSource(stream);
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      // Log-spaced bins cover the full audible range.
      const ends = new Uint16Array(waveColumns);
      const high = Math.min(bins.length, Math.round(16000 * analyser.fftSize / context.sampleRate));
      for (let i = 0; i < ends.length; i++) ends[i] = Math.ceil(high ** ((i + 1) / ends.length));
      return {
        release,
        sample(levels, trace) {
          if (channel.muted || channel.readyState !== "live" || context.state !== "running") return false;
          analyser.getByteFrequencyData(bins);
          analyser.getFloatTimeDomainData(trace);
          for (let i = 0; i < levels.length; i++) {
            let level = 0;
            const start = Math.min(ends[i] - 1, ends[i - 1] || 0);
            for (let j = start; j < ends[i]; j++) level = Math.max(level, bins[j]);
            levels[i] = level / 255;
          }
          return true;
        }
      };
    } catch (_) {
      release();
      return null;
    }
  }

  // Safari does not expose captureStream on the preview. Decode only a readable
  // copy of the current public preview. No microphone, speaker or player graph.
  const waveColumns = 136;
  const waveRuler = "linear-gradient(#68676e,#68676e) center / 100% 2px no-repeat";
  const offlineAudio = root.OfflineAudioContext || root.webkitOfflineAudioContext;
  let waveDecoder;
  function readablePreview(src) {
    if (!offlineAudio || !root.AbortController || !root.fetch || !src) return false;
    const connection = root.navigator.connection;
    if (connection?.saveData || /2g/.test(connection?.effectiveType)) return false;
    const url = new URL(src, root.location.href);
    return url.origin === "https://audio-ssl.itunes.apple.com" && !url.username && !url.password &&
      !url.search && !url.hash && /^\/itunes-assets\/(?:AudioPreview\d+|Music\d*)\/(?:[\w-]+\/)+[\w.-]+\.m4a$/i.test(url.pathname);
  }

  async function readWave(src, duration, signal, busy) {
    const response = await root.fetch(src, {
      mode: "cors", credentials: "omit", cache: "force-cache", redirect: "error",
      referrerPolicy: "no-referrer", priority: "low", signal
    });
    const limit = 3 * 1024 * 1024;
    const length = Number(response.headers.get("content-length"));
    if (signal.aborted || response.status !== 200 || !response.body?.getReader || length > limit) return;
    const idle = async () => {
      while (!signal.aborted && busy()) await new Promise(resolve => root.setTimeout(resolve, 60));
    };
    if (busy()) await idle();
    if (signal.aborted) return;
    // Use the final decoder buffer directly when the byte count is known.
    // Streaming/encoded responses keep the same limit on actual bytes read.
    const known = Number.isSafeInteger(length) && length > 0 && !response.headers.get("content-encoding");
    let bytes = known ? new Uint8Array(length) : null;
    const chunks = [];
    const reader = response.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (busy()) await idle();
      if (signal.aborted || size + value.byteLength > limit) return;
      // A CORS response can expose the compressed length but hide its
      // encoding. Bound the decoded stream independently of that hint.
      if (bytes && size + value.byteLength > bytes.length) {
        if (size) chunks.push(bytes.subarray(0, size));
        bytes = null;
      }
      if (bytes) bytes.set(value, size);
      else chunks.push(value);
      size += value.byteLength;
    }
    if (!size) return;
    if (busy()) await idle();
    if (signal.aborted) return;
    if (bytes && size < bytes.length) bytes = bytes.slice(0, size);
    if (!bytes) {
      bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      chunks.length = 0;
    }
    // Keep a single, output-free decoder. Only the current recording
    // retains samples, and older results cannot be promoted by a new vote.
    if (!waveDecoder) waveDecoder = new offlineAudio(1, 1, 16000);
    const buffer = await waveDecoder.decodeAudioData(bytes.buffer);
    if (busy()) await idle();
    if (signal.aborted || buffer.length < waveColumns || buffer.numberOfChannels > 2 ||
        Math.abs(buffer.duration - duration) > 0.25) return;

    // Combine energy, not signed channels. Out-of-phase stereo is not silence.
    // Keep just the louder channel for a short, time-aligned oscilloscope trace.
    const bars = new Float32Array(waveColumns);
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    let max = 0, lMax = 0, rMax = 0, start = 0;
    let slice = root.performance.now();
    for (let i = 0; i < bars.length; i++) {
      if (i % 4 === 0 && (root.performance.now() - slice >= 2 || busy())) {
        do {
          await new Promise(resolve => root.setTimeout(resolve, busy() ? 60 : 0));
          if (signal.aborted) return;
        } while (busy());
        slice = root.performance.now();
      }
      const end = Math.floor((i + 1) * left.length / bars.length);
      let energy = 0, peakL = 0, peakR = 0;
      for (let j = start; j < end; j++) {
        const a = left[j], b = right[j];
        peakL = Math.max(peakL, Math.abs(a));
        peakR = Math.max(peakR, Math.abs(b));
        energy += a * a + b * b;
      }
      const rms = Math.sqrt(energy / (2 * (end - start)));
      bars[i] = 0.25 * Math.max(peakL, peakR) + 0.75 * rms;
      max = Math.max(max, bars[i]);
      lMax = Math.max(lMax, peakL);
      rMax = Math.max(rMax, peakR);
      start = end;
    }
    for (let i = 0; i < bars.length; i++) bars[i] /= Math.max(0.05, max);
    return { bars, samples: rMax > lMax ? right : left };
  }

  // Only the visible, playing preview can own an analysis or a drawing loop.
  function studioWave(scale, card, audio) {
    const motion = root.matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = scale.querySelector("canvas");
    const paths = scale.querySelectorAll("path");
    const head = scale.querySelector("i");
    const disc = card.querySelector(".studio-disc-light");
    const point = head.querySelector("b");
    // Share the trace's samples and scheduling. Only two small composited
    // layers change, with fast attack and a softer release between peaks.
    let lastLevel = 0;
    function illuminate(rms) {
      const level = Math.round(20 * Math.min(1, Math.sqrt(rms * 1.7)));
      if (lastLevel === level) return;
      lastLevel = level;
      if (disc) disc.style.opacity = String(level / 20);
      if (point) point.style.transform = "scale(" + (level / 20) + ")";
    }
    // Keep timing independent of layout. ResizeObserver supplies the current
    // seek width even across rotation, split view and opening the filters.
    let seekWidth = 0;
    if (root.ResizeObserver) {
      new root.ResizeObserver(entries => {
        seekWidth = entries[0]?.contentRect.width || 0;
      }).observe(scale);
    }
    const levels = new Float32Array(waveColumns), trace = new Float32Array(1024);
    let media, key, source, spectrum, ctx, frame = 0, lastDraw = 0;
    let visible = !root.IntersectionObserver, pageOpen = true;
    let request, attempted = false, wave, pending;
    const busy = () => root.studioWaveBusy?.() ||
      card.matches(".is-dragging,.is-gliding,.is-swipe-awaiting,.is-returning");

    function analyze() {
      if (attempted || request || wave || pending || media.mediaKeys || media.srcObject ||
          media.duration < 1 || media.duration > 90 || !Number.isFinite(media.duration)) return;
      // Some WebKit builds play AAC but cannot decode it through Web Audio.
      // Prefer measured RMS where available, without a second media request.
      const packed = root.studioPreviewEnvelope?.(key, source, media.duration);
      if (packed) {
        const raw = root.atob(packed);
        const bars = new Float32Array(waveColumns);
        for (let i = 0; i < waveColumns; i++) {
          const j = i * 4;
          bars[i] = Math.max(raw.charCodeAt(j), raw.charCodeAt(j+1),
            raw.charCodeAt(j+2), raw.charCodeAt(j+3)) / 255;
        }
        pending = { bars, rms: raw };
        attempted = true;
        return;
      }
      if (!readablePreview(source)) return;
      attempted = true;
      const job = request = new root.AbortController();
      const timer = root.setTimeout(() => job.abort(), 8500);
      readWave(source, media.duration, job.signal, busy).then(result => {
        // An in-flight decode cannot be canceled. Ignore it after any handoff,
        // including A -> B -> A. Only an idle paint may change the SVGs.
        if (job === request && !job.signal.aborted) pending = result;
      }).catch(() => {
        // A blocked, partial or undecodable preview still plays natively.
      }).finally(() => {
        root.clearTimeout(timer);
        job.abort();
        if (job === request) request = null;
      });
    }

    function showOverview() {
      wave = pending;
      pending = null;
      let shape = "";
      for (let i = 0; i < waveColumns; i++) {
        const h = Math.round(wave.bars[i] * 40);
        shape += "M" + (2 + 4 * i) + " " + (44 - h) + "v" + (2 * h);
      }
      for (const path of paths) path.setAttribute("d", shape);
      scale.style.removeProperty("background");
    }

    function paint(time) {
      const position = Math.min(1, time / media.duration);
      const cursor = position * waveColumns;
      let sampled = false;
      if (spectrum) {
        try { sampled = spectrum.sample(levels, trace); }
        catch (_) { spectrum.release(); spectrum = null; }
      }
      if (!sampled && !attempted && !wave && !pending) analyze();
      if (pending) showOverview();
      const mode = sampled ? "spectrum" : wave ? "envelope" : "clock";
      const samples = sampled ? trace : wave?.samples;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // The seek control already owns two identical, clipped SVGs for a
      // decoded recording. Only a live spectrum needs new bars every tick.
      if (sampled) {
        let previousColor;
        for (let i = 0; i < waveColumns; i++) {
          const h = Math.round(80 * levels[i]);
          const color = i < cursor ? "#c45140" : "#55545e";
          if (color !== previousColor) ctx.fillStyle = previousColor = color;
          ctx.fillRect(i * 8 + 1, 88 - h, 5.5, 2 * h);
        }
      }
      if (samples) {
        // A 34 ms window of the recording at the native playhead. No
        // synthesized beat, style-based heights or motion during silence.
        const from = sampled ? samples.length - 544 : Math.floor(position * samples.length) - 272;
        // Bound work to one span per display column. Retain both extrema
        // rather than discarding transients when two samples share a pixel.
        ctx.fillStyle = "#ff9973";
        let last = samples[from] || 0, power = 0;
        for (let i = 0; i < 544; i += 2) {
          const a = samples[from + i] || 0, b = samples[from + i + 1] || 0;
          power += a * a + b * b;
          const top = Math.round(82 * Math.max(last, a, b));
          const bottom = Math.round(82 * Math.min(last, a, b));
          ctx.fillRect(i * 2, 86 - top, 4, 4 + top - bottom);
          last = b;
        }
        illuminate(Math.sqrt(power / 544));
      } else if (wave?.rms) {
        // Highlight the measured level at the actual playhead. Seeking and
        // resuming use the same clock as the audio; there is no beat timer.
        const bin = Math.min(wave.rms.length - 1, Math.floor(position * wave.rms.length));
        const rms = wave.rms.charCodeAt(bin) / 255;
        illuminate(rms);
        const h = Math.round(80 * rms);
        ctx.fillStyle = "#ff9973";
        if (h) ctx.fillRect(Math.floor(bin / 4) * 8 + 1, 88 - h, 6, 2 * h);
      } else {
        // No access to samples. Show only elapsed time, never fake audio.
        illuminate(0);
        ctx.fillStyle = "#ff654b";
        ctx.fillRect(0, 85, position * canvas.width, 6);
      }
      if (scale.dataset.waveMode !== mode) scale.dataset.waveMode = mode;
      if (seekWidth) {
        if (head.style.left !== "0px") head.style.left = "0px";
        head.style.transform = "translateX(" + (position * seekWidth).toFixed(2) + "px)";
      } else {
        head.style.removeProperty("transform");
        head.style.left = (position * 100).toFixed(2) + "%";
      }
    }

    function stop() {
      illuminate(0);
      if (frame) root.cancelAnimationFrame(frame);
      frame = 0;
      lastDraw = 0;
      if (request) {
        request.abort();
        request = null;
        attempted = false;
      }
      spectrum?.release();
      spectrum = null;
      if (scale.dataset.waveMode) {
        delete scale.dataset.waveMode;
        head.style.removeProperty("left");
        head.style.removeProperty("transform");
      }
    }
    function playing() {
      return media && visible && pageOpen && !doc.hidden && !motion.matches &&
        !media.paused && !media.ended && !media.seeking && !media.error && media.readyState >= 3 &&
        media.dataset.previewTrackKey === key && media.currentSrc === source && media === audio();
    }
    function tick(now) {
      // WebKit can synchronize with the media process even for getters.
      // Never query it on skipped frames or while the sleeve is in motion.
      if (now - lastDraw >= 32 && !busy()) {
        if (!playing()) { stop(); return; }
        try {
          if (!lastDraw) spectrum = previewSpectrum(media);
          lastDraw = now;
          paint(media.currentTime);
        } catch (_) {
          // A detached stream or a lost canvas must leave the native seek usable.
          stop();
          ctx = null;
          return;
        }
      }
      frame = root.requestAnimationFrame(tick);
    }
    function sync() {
      if (media && visible && pageOpen && !doc.hidden && !motion.matches && busy()) {
        if (!frame) frame = root.requestAnimationFrame(() => { frame = 0; sync(); });
        return;
      }
      if (!playing()) { stop(); return; }
      if (frame) return;
      if (ctx === undefined) {
        try { ctx = canvas.getContext("2d"); } catch (_) { ctx = null; }
      }
      if (ctx) frame = root.requestAnimationFrame(tick);
    }
    if (root.IntersectionObserver) {
      new root.IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
      }).observe(scale);
      // A tall phone can show the waveform with the record already offscreen.
      // Stop the compositor separately without pausing playback or the clock.
      const sleeve = card.querySelector(".swipe-hero-art");
      if (sleeve) new root.IntersectionObserver(entries => {
        sleeve.classList.toggle("studio-offscreen", !entries[entries.length - 1].isIntersecting);
      }).observe(sleeve);
    }
    motion.addEventListener?.("change", sync);
    doc.addEventListener("visibilitychange", sync);
    root.addEventListener("pagehide", () => { pageOpen = false; stop(); });
    root.addEventListener("pageshow", () => { pageOpen = true; sync(); });
    return function update(player, id) {
      const src = player?.currentSrc;
      if (media !== player || key !== id || src !== source) {
        stop();
        key = id;
        media = player;
        source = src;
        attempted = false;
        pending = null;
        if (wave) {
          wave = null;
          for (const path of paths) path.removeAttribute("d");
        }
        scale.style.background = waveRuler;
      }
      sync();
    };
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
    // Keep keyboard and visual order identical. Daily picks stay available below the deck.
    const djIntro = doc.getElementById("djIntentPanel");
    const djQuick = doc.getElementById("djIntentSurpriseBtn");
    const daily = doc.getElementById("dailyDjPanel");
    const explore = doc.getElementById("djExploreOtherBtn");
    if (djQuick) djIntro?.prepend(djQuick);
    if (daily) doc.getElementById("djDiscoveryResults")?.after(daily);
    if (explore) explore.hidden = false;
    const tools = doc.createElement("div");
    tools.className = "studio-tools";
    const state = doc.createElement("span");
    tools.append(state);
    // One keyboard target moves between the welcome screen and the player.
    const choices = doc.createElement("div");
    choices.className = "studio-choices";
    const surprise = doc.createElement("button");
    surprise.type = "button";
    surprise.id = "studioSurpriseBtn";
    const surpriseLabel = doc.createElement("span");
    surprise.append(navIcon("dice"), surpriseLabel);
    surprise.addEventListener("click", event => {
      root.activateDiscoveryAction(event, root.runStudioSurprise);
    });
    filters.before(choices);
    choices.append(filters, surprise);
    // Follow the transport's existing busy state, including first play.
    const syncBusy = () => { surprise.disabled = next.disabled; };
    new root.MutationObserver(syncBusy).observe(next, { attributeFilter: ["disabled"] });
    syncBusy();
    const styleLabel = doc.createElement("span");
    styleLabel.className = "studio-style-label";
    const equalizer = navIcon("volume");
    const wave = doc.createElement("div");
    wave.className = "studio-wave";
    const scale = '<svg viewBox="0 0 544 88" preserveAspectRatio="none" aria-hidden="true"><path stroke="currentColor" stroke-width="2.6"/></svg>';
    wave.innerHTML = '<div class="studio-scale">' + scale + scale +
      '<canvas width="1088" height="176" aria-hidden="true"></canvas>' +
      '<i aria-hidden="true"><b></b></i><input class="studio-seek" type="range" min="0" max="1" step="0.1" value="0" disabled /></div>' +
      '<div class="studio-clock" aria-hidden="true"><span>00:00</span><b></b><span>--:--</span></div>';
    const seek = wave.querySelector("input");
    const clock = wave.lastElementChild;
    // One active transport. Leave the HTML fallback in place until the
    // wave and playback button can control the same media element.
    function transport(waveOnly) {
      const media = audio();
      const controlled = preview.dataset.studioTransport === "wave";
      if (waveOnly && media) {
        if (!controlled) preview.dataset.studioTransport = "wave";
        if (media.controls) media.controls = false;
      } else if (controlled) {
        delete preview.dataset.studioTransport;
        if (media && !media.controls) media.controls = true;
      }
    }
    const platforms = panel.querySelector(".listening-platforms");
    // WebKit can hand music.apple.com to an installed app without creating
    // a tab. Leave that navigation native. If the listener stays here,
    // offer the exact recording URL without a second navigation or player.
    const apple = doc.getElementById("appleMusicLink");
    if (platforms && apple) {
      let pending, fallback;
      const clear = () => {
        root.clearTimeout(pending);
        fallback?.remove();
        fallback = null;
      };
      new root.MutationObserver(clear).observe(apple, { attributeFilter: ["hidden", "href"] });
      root.addEventListener("blur", clear);
      doc.addEventListener("visibilitychange", clear);
      apple.addEventListener("click", () => {
        clear();
        const url = apple.href;
        pending = root.setTimeout(() => {
          if (doc.hidden || !doc.hasFocus() || !live || apple.hidden || apple.href !== url) return;
          const copy = doc.createElement("button");
          copy.type = "button";
          copy.className = "studio-apple-copy";
          const lang = doc.documentElement.lang.slice(0, 2);
          copy.textContent = lang === "pt" ? "Copiar link do Apple Music" :
            lang === "es" ? "Copiar enlace de Apple Music" : "Copy Apple Music link";
          copy.addEventListener("click", async () => {
            if (apple.hidden || apple.href !== url) return clear();
            try {
              await root.navigator.clipboard.writeText(url);
              copy.textContent = lang === "pt" ? "Link copiado" : lang === "es" ? "Enlace copiado" : "Link copied";
            } catch {
              if (!copy.isConnected) return;
              const field = doc.createElement("input");
              field.readOnly = true;
              field.value = url;
              field.setAttribute("aria-label", copy.textContent);
              copy.replaceWith(field);
              fallback = field;
              field.select();
            }
          });
          fallback = copy;
          platforms.append(copy);
        }, 1250);
      });
    }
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
    const updateWave = studioWave(wave.firstElementChild, card, audio);
    const time = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(Math.floor(n % 60)).padStart(2, "0");
    const label = (el, value) => { if (el.textContent !== value) el.textContent = value; };
    let live = false, words, currentKey, lastPosition = "";
    let pendingClock = 0, clockKey;
    function draw(event) {
      if (!live) return;
      if (event && event.target !== audio()) return;
      // Several events can arrive together as preloaded players swap roles.
      // Reset the outgoing clock once, then sample only the final player
      // after the handoff. Never hold on to the media from an old event.
      const moving = root.studioWaveBusy?.() || card.matches(".is-dragging,.is-returning");
      if (moving) {
        if (!pendingClock) pendingClock = root.requestAnimationFrame(() => { pendingClock = 0; draw(); });
        // The scheduled draw reads only the final owner once motion ends.
        // In particular do not start another waveform transfer while a
        // short-lived card is still entering or the user holds a swipe.
        if (clockKey === currentKey) return;
      } else if (pendingClock) {
        root.cancelAnimationFrame(pendingClock);
        pendingClock = 0;
      }
      clockKey = currentKey;
      const media = moving ? null : audio();
      const duration = media?.duration;
      const ready = Number.isFinite(duration) && duration > 0 && media.readyState >= 1 &&
        !media.error && media.dataset.previewTrackKey === currentKey;
      const position = ready ? Math.min(media.currentTime, duration) : 0;
      updateWave(ready && preview.dataset.directAudio === "true" ? media : null, currentKey);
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
      label(state, showButton && mode === "playing" ? words.playing : showButton && mode === "loading" ? words.loading : words.current);
      const pause = showButton && direct && mode === "playing";
      if (pause && play.getAttribute("aria-label") !== words.pause) play.setAttribute("aria-label", words.pause);
      if (!pause && play.hasAttribute("aria-label")) play.removeAttribute("aria-label");
      const title = pause ? words.pause : play.textContent;
      if (play.title !== title) play.title = title;
      draw();
    }
    // Preloaded audio elements exchange roles. Observe the panel once, in
    // capture phase, and ignore events from standby or retired recordings.
    for (const name of ["timeupdate", "loadedmetadata", "durationchange", "emptied", "seeking", "seeked", "playing", "waiting", "pause", "ended", "error"]) {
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
        space: "Espaço", toggle: "Play / pausa", skip: "Outra faixa", surprise: "Surpreenda-me",
        hint: "Sugestões que podem mudar com sua escolha"
      },
      en: {
        playing: "Now playing", loading: "Loading", current: "Current track", pause: "Pause",
        styles: "Styles", seek: "Preview position", upcoming: "Up next",
        space: "Space", toggle: "Play / pause", skip: "Another track", surprise: "Surprise me",
        hint: "Suggestions may change with your choice"
      },
      es: {
        playing: "Sonando", loading: "Cargando", current: "Pista actual", pause: "Pausar",
        styles: "Estilos", seek: "Posición del avance", upcoming: "A continuación",
        space: "Espacio", toggle: "Reproducir / pausar", skip: "Otra pista", surprise: "Sorpréndeme",
        hint: "Las sugerencias pueden cambiar con tu elección"
      }
    };
    function sync(empty) {
      words = copy[doc.documentElement.lang.slice(0, 2)] || copy.en;
      label(surpriseLabel, words.surprise);
      const active = !empty;
      if (live !== active) {
        live = active;
        panel.classList.toggle("studio-live", live);
        if (live) {
          filters.append(equalizer, styleLabel);
          tools.append(surprise, next, filters);
          card.before(tools);
          actions.prepend(wave);
          like.before(play);
          (platforms || actions).after(strip);
          syncShortcuts();
        } else {
          styleLabel.remove();
          equalizer.remove();
          choices.append(filters, surprise);
          next.removeAttribute("title");
          like.before(next);
          (audio() || status).after(play);
          play.removeAttribute("aria-label");
          transport(false);
          tools.remove();
          if (pendingClock) root.cancelAnimationFrame(pendingClock);
          pendingClock = 0;
          clockKey = undefined;
          updateWave(null, null);
          wave.remove();
          strip.remove();
          card.removeAttribute("aria-keyshortcuts");
        }
      }
      if (!live) return;
      reset();
      label(styleLabel, words.styles);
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
    art.innerHTML = '<svg viewBox="0 0 320 320" fill="none"><rect class="signal-sleeve" x="54" y="54" width="212" height="212" rx="12" transform="rotate(-13 160 160)"/><circle class="signal-disc" cx="160" cy="160" r="126"/><g class="signal-rotor"><g class="signal-grooves">' + [114,103,92,81,70,59].map(r => `<circle cx="160" cy="160" r="${r}"/>`).join("") + '</g><path class="signal-shine" d="M73 102a105 105 0 0 1 75-47m24 210a105 105 0 0 0 75-47"/><circle class="signal-label" cx="160" cy="160" r="40"/><path class="signal-wave" d="M141 161v-9m9 20v-33m10 42v-50m10 40v-27m9 18v-11"/><circle cx="160" cy="160" r="3" fill="#211618"/></g></svg>';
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
  function mountPlaylistExport() {
    const clear = doc.getElementById("summaryLikedTracksClearBtn");
    const views = doc.getElementById("libraryViews");
    const liked = views?.querySelector('[data-library-view="liked"]');
    if (!clear || !liked) return;
    const trigger = doc.createElement("button");
    const title = doc.createElement("span");
    const hint = doc.createElement("p");
    trigger.id = "spotifyExportBtn";
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "dialog");
    hint.hidden = true;
    hint.setAttribute("role", "status");
    trigger.append(navIcon("library"), title, navIcon("arrow"));
    views.after(trigger, hint);
    const lang = () => doc.documentElement.lang.slice(0, 2);
    const sync = () => {
      title.textContent = ({ pt: "Criar playlist no Spotify", es: "Crear playlist en Spotify" })[lang()] || "Create Spotify playlist";
      trigger.hidden = clear.disabled || liked.getAttribute("aria-pressed") !== "true";
      hint.hidden = true;
    };
    const watcher = new root.MutationObserver(sync);
    watcher.observe(clear, { attributeFilter: ["disabled"] });
    watcher.observe(liked, { attributeFilter: ["aria-pressed"] });
    root.addEventListener("sonic:language-changed", sync);
    sync();
    let styles;
    trigger.addEventListener("click", async () => {
      if (trigger.disabled || !likedTrackHistory.length) return;
      const generation = recommendationSessionGeneration, profile = sessionProfileKey();
      const current = () => recommendationSessionIsCurrent(generation) && sessionProfileKey() === profile;
      trigger.disabled = true;
      hint.hidden = true;
      try {
        // Keep the player and swipe startup free of Spotify connections and code.
        styles ||= new Promise((resolve, reject) => {
          const link = doc.createElement("link");
          link.rel = "stylesheet";
          link.href = "/spotify-playlist.css";
          link.onload = resolve;
          link.onerror = () => { styles = null; link.remove(); reject(new Error("stylesheet")); };
          doc.head.append(link);
        });
        const [playlist] = await Promise.all([import("./spotify-playlist.js"), styles]);
        if (!current() || !trigger.getClientRects().length) return;
        const tracks = likedTrackHistory.map(({ song, artist, isrc, spotifyUrl }) => ({ song, artist, isrc, spotifyUrl }));
        trigger.disabled = false;
        trigger.focus({ preventScroll: true });
        playlist.openSpotifyPlaylist(tracks, current);
      } catch {
        hint.hidden = !current();
        hint.textContent = ({ pt: "Não foi possível abrir a exportação. Tente de novo.", es: "No se pudo abrir la exportación. Inténtalo de nuevo." })[lang()] || "Could not open export. Please try again.";
      } finally { trigger.disabled = false; }
    });
  }

  function mount() {
    if (mounted || !enabled()) return false;
    const hero = doc.querySelector("#appContent > .hero");
    const nav = doc.getElementById("appTabBar");
    if (!hero || !nav) return false;
    mounted = true;
    doc.documentElement.classList.add("sonic-web-refresh");
    if (root.CSS?.supports?.("-webkit-touch-callout", "none")) doc.documentElement.classList.add("ios-swipe-surface");
    doc.documentElement.dataset.webVisualVersion = "20261221studio60";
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
      // these controls and let the browser decide where focus goes on either side.
      const effectsToggle = volumeControl.querySelector("#uiEffectsToggle");
      menu.addEventListener("keydown", event => {
        if (!menu.open || event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
        if (!slider || slider.disabled) return;
        if (event.target === summary && !event.shiftKey) slider.focus({ preventScroll: true });
        else if (event.target === slider && event.shiftKey) summary.focus({ preventScroll: true });
        else if (effectsToggle && event.target === slider) effectsToggle.focus({ preventScroll: true });
        else if (effectsToggle && event.target === effectsToggle && event.shiftKey) slider.focus({ preventScroll: true });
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
    mountPlaylistExport();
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
