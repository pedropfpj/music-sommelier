import { spotifyTrackId, spotifyQuery, selectSpotifyTrack } from "./spotify-match.js";

export const playlistName = "Músicas curtidas no Sonic Search";
const writeScope = "playlist-modify-private";
const api = "https://api.spotify.com/v1";
const accounts = "https://accounts.spotify.com";
const trackId = /^[A-Za-z0-9]{22}$/;

function failure(kind, extra = {}) {
  return Object.assign(new Error(kind), { kind, ...extra });
}

// Never follow redirects with a bearer token, cache responses or retry a POST.
// An interrupted response does not prove Spotify rejected the write.
async function request(url, options, signal) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 18000);
  signal.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(url, {
      credentials: "omit", redirect: "error", cache: "no-store",
      referrerPolicy: "no-referrer", ...options, signal: controller.signal
    });
    if (!response.ok) {
      const kind = ({ 401: "expired", 403: "access", 429: "quota" })[response.status] || "network";
      throw failure(kind, { status: response.status });
    }
    const data = await response.json();
    signal.throwIfAborted();
    return data;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export function spotify(path, token, signal, body) {
  const headers = { Authorization: "Bearer " + token };
  if (body) headers["Content-Type"] = "application/json";
  return request(api + path, {
    method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined
  }, signal);
}

export async function preparePlaylist(tracks, token, signal, onProgress = () => {}) {
  const unique = new Set(), included = [], missing = [], resolved = new Map();
  let duplicates = 0, count = 0;
  for (const track of tracks) {
    signal.throwIfAborted();
    let id = spotifyTrackId(track);
    if (!id) {
      const q = spotifyQuery(track);
      if (q && !resolved.has(q)) {
        const query = new URLSearchParams({ q, type: "track", limit: "10" });
        const data = await spotify("/search?" + query, token, signal);
        if (!Array.isArray(data?.tracks?.items)) throw failure("network");
        resolved.set(q, data.tracks.items);
      }
      if (q) id = selectSpotifyTrack(track, resolved.get(q));
    }
    if (!id) missing.push(track);
    else if (unique.has(id)) duplicates++;
    else { unique.add(id); included.push(track); }
    onProgress(++count, tracks.length);
  }
  return { ids: [...unique], included, missing, duplicates };
}

// Never append to a playlist previously returned in this tab, even if a
// creation response is replayed. Keep only playlist IDs, in memory.
const createdHere = new Set();

export async function createPlaylist(ids, token, signal, onProgress = () => {}) {
  const unique = [...new Set(ids)];
  if (!unique.length || unique.some(id => typeof id !== "string" || !trackId.test(id))) throw failure("invalid");
  const created = await spotify("/me/playlists", token, signal, { name: playlistName, public: false });
  const id = created?.id;
  if (typeof id !== "string" || !trackId.test(id) || created.public !== false || createdHere.has(id)) throw failure("unconfirmed");
  createdHere.add(id);
  let added = 0;
  try {
    while (added < unique.length) {
      const uris = unique.slice(added, added + 100).map(value => "spotify:track:" + value);
      const result = await spotify("/playlists/" + id + "/items", token, signal, { uris });
      if (!result?.snapshot_id) throw failure("unconfirmed");
      added += uris.length;
      onProgress(added, unique.length);
    }
    return { id, added };
  } catch (error) {
    throw failure(error.kind || "network", { playlistId: id, added, status: error.status });
  }
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

// The verifier, likes and token stay in the original tab. Only a one-use
// authorization code returns via the same-origin, randomly named channel.
export async function authorization(signal, { verifyPrivate = false } = {}) {
  // Only the isolated local check needs read access. The web app requests write access alone.
  const scope = verifyPrivate && location.hostname === "127.0.0.1"
    ? writeScope + " playlist-read-private" : writeScope;
  if (!window.isSecureContext || !window.BroadcastChannel || !window.crypto?.subtle) throw failure("browser");
  const config = await request("/api/social-config?feature=spotify-playlist", {}, signal);
  const client_id = config?.clientId;
  if (!config?.enabled || typeof client_id !== "string" || !/^[a-zA-Z0-9]{32}$/.test(client_id)) throw failure("unavailable");
  const redirect_uri = location.origin + "/spotify-callback.html";
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const code_verifier = base64url(crypto.getRandomValues(new Uint8Array(64)));
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code_verifier));
  const params = new URLSearchParams({
    response_type: "code", client_id, redirect_uri, state, scope,
    code_challenge_method: "S256", code_challenge: base64url(new Uint8Array(challenge))
  });
  return {
    url: accounts + "/authorize?" + params,
    async connect() {
      signal.throwIfAborted();
      const code = await new Promise((resolve, reject) => {
        const mail = new BroadcastChannel("sonic-spotify-" + state);
        const end = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", cancel);
          mail.close();
        };
        const cancel = () => { end(); reject(failure("expired")); };
        const timer = setTimeout(cancel, 5 * 60 * 1000);
        signal.addEventListener("abort", cancel, { once: true });
        mail.onmessage = ({ data }) => {
          if (data?.state !== state) return;
          mail.postMessage({ received: true });
          end();
          if (typeof data.code === "string" && data.code && !data.error) resolve(data.code);
          else reject(failure("denied"));
        };
      });
      const response = await request(accounts + "/api/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id, code_verifier, redirect_uri, code })
      }, signal);
      if (!response?.access_token || !scope.split(" ").every(value => response.scope?.split(" ").includes(value))) throw failure("access");
      return response.access_token;
    }
  };
}

const copy = {
  pt: {
    private: "Spotify  /  Nova playlist privada", close: "Fechar",
    about: "Cada envio cria uma playlist privada com todas as curtidas, mesmo com filtros. As anteriores ficam como estão.",
    share: "Após a autorização, usamos os títulos, artistas e códigos das faixas para encontrá-las no Spotify. Você confere o resultado antes de criar.",
    connect: "Conectar ao Spotify", waiting: "Autorize no Spotify e volte a esta aba.", loading: "Preparando a conexão…",
    matching: "Buscando no Spotify", saving: "Adicionando", done: "Playlist privada criada", open: "Abrir no Spotify",
    confirmed: "Faixas confirmadas", missing: "Sem correspondência segura", duplicates: "Repetidas ignoradas",
    count: "Curtidas", create: "Criar playlist privada", nothing: "Nenhuma correspondência segura. Não criamos uma playlist.",
    unavailable: "A conexão com o Spotify ainda não está configurada.", denied: "Autorização cancelada. Nenhuma playlist foi criada.",
    access: "O Spotify não liberou o acesso para esta conta.", expired: "A autorização expirou. Feche e tente de novo.",
    quota: "O Spotify limitou as consultas. Tente mais tarde.", browser: "Abra o Sonic Search no Safari ou no Chrome atualizado para conectar.",
    network: "Não foi possível concluir a conexão. Tente novamente mais tarde.",
    partial: "A playlist foi criada, mas o envio ficou incompleto. Faixas confirmadas",
    unconfirmed: "Não recebemos a confirmação. Confira seu Spotify antes de tentar de novo.",
    stop: "Se sair agora, a playlist pode ficar incompleta. Sair mesmo assim?"
  },
  en: {
    private: "Spotify  /  New private playlist", close: "Close", about: "Each export creates a private playlist with all your likes, regardless of filters. Earlier playlists stay unchanged.",
    share: "After authorization we use track titles, artists and IDs to find matches on Spotify. Review the results before creating.",
    connect: "Connect to Spotify", waiting: "Authorize on Spotify and return to this tab.", loading: "Preparing connection…",
    matching: "Matching on Spotify", saving: "Adding tracks", done: "Private playlist created", open: "Open in Spotify",
    confirmed: "Confirmed tracks", missing: "No reliable match", duplicates: "Duplicates skipped", count: "Liked tracks",
    create: "Create private playlist", nothing: "No reliable matches. No playlist was created.",
    unavailable: "Spotify is not configured yet.", denied: "Authorization canceled. No playlist was created.",
    access: "Spotify did not grant access for this account.", expired: "Authorization expired. Close and try again.",
    quota: "Spotify limited requests. Try again later.", browser: "Open Sonic Search in an updated version of Safari or Chrome to connect.",
    network: "Could not connect. Try again later.", partial: "Playlist created. Transfer interrupted. Confirmed tracks",
    unconfirmed: "No confirmation received. Check your Spotify before trying again.",
    stop: "Leaving now may leave the playlist incomplete. Leave anyway?"
  },
  es: {
    private: "Spotify  /  Nueva playlist privada", close: "Cerrar", about: "Cada envío crea una playlist privada con todas tus favoritas, sin aplicar filtros. Las anteriores se conservan.",
    share: "Con tu permiso usamos títulos, artistas y códigos para buscar las canciones en Spotify. Revisa el resultado antes de crear la playlist.",
    connect: "Conectar con Spotify", waiting: "Autoriza en Spotify y vuelve a esta pestaña.", loading: "Preparando la conexión…",
    matching: "Buscando en Spotify", saving: "Añadiendo", done: "Playlist privada creada", open: "Abrir en Spotify",
    confirmed: "Canciones confirmadas", missing: "Sin coincidencia segura", duplicates: "Repetidas omitidas", count: "Favoritas",
    create: "Crear playlist privada", nothing: "No hay coincidencias seguras. No se creó ninguna playlist.",
    unavailable: "La conexión con Spotify aún no está configurada.", denied: "Autorización cancelada. No se creó ninguna playlist.",
    access: "Spotify no autorizó esta cuenta.", expired: "Autorización caducada. Cierra e intenta de nuevo.",
    quota: "Spotify limitó las consultas. Inténtalo más tarde.", browser: "Abre Sonic Search en Safari o Chrome actualizado para conectar.",
    network: "Error de conexión. Inténtalo más tarde.", partial: "Playlist creada. Envío interrumpido. Canciones confirmadas",
    unconfirmed: "Sin confirmación. Revisa Spotify antes de volver a intentarlo.",
    stop: "Salir ahora puede dejar la playlist incompleta. ¿Quieres salir?"
  }
};

export function openSpotifyPlaylist(tracks, isCurrent) {
  if (!tracks.length || !isCurrent() || document.getElementById("spotifyExport")) return;
  const words = copy[document.documentElement.lang.slice(0, 2)] || copy.en;
  const controller = new AbortController();
  const { signal } = controller;
  const node = (tag, text = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const dialog = node("dialog");
  dialog.id = "spotifyExport";
  dialog.setAttribute("aria-labelledby", "spotifyExportTitle");
  const title = node("h2", playlistName);
  title.id = "spotifyExportTitle";
  const close = node("button", "×");
  close.type = "button";
  close.setAttribute("aria-label", words.close);
  const status = node("p", words.loading);
  status.setAttribute("role", "status");
  const body = node("div");
  const footer = node("footer");
  const exit = node("button", words.close);
  exit.type = "button";
  const action = el => footer.replaceChildren(exit, ...(el ? [el] : []));
  const link = (label, href) => {
    const a = node("a", label + " ↗");
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.href = href;
    return a;
  };
  const showPlaylist = id => action(link(words.open, "https://open.spotify.com/playlist/" + id));
  dialog.append(close, node("small", words.private), title, status, body, footer);
  document.body.append(dialog);
  let writing = false;
  const dispose = () => {
    controller.abort();
    dialog.close();
    dialog.remove();
  };
  const active = () => {
    if (!signal.aborted && !isCurrent()) dispose();
    return !signal.aborted;
  };
  signal.addEventListener("abort", () => { body.replaceChildren(); footer.replaceChildren(); }, { once: true });
  window.addEventListener("sonic:profile-changed", active, { signal });
  window.addEventListener("pagehide", dispose, { signal });
  close.onclick = exit.onclick = () => {
    if (!writing || window.confirm(words.stop)) dispose();
  };
  dialog.oncancel = event => { event.preventDefault(); close.click(); };
  dialog.onclose = () => { if (!signal.aborted) dispose(); };
  const fail = error => {
    if (!active()) return;
    action();
    if (error.playlistId) {
      status.textContent = words.partial + " · " + error.added;
      showPlaylist(error.playlistId);
    } else if (writing && !error.status) status.textContent = words.unconfirmed;
    else status.textContent = words[error.kind] || words.network;
  };
  const progress = label => (count, total) => {
    if (active()) status.textContent = label + " · " + count + " / " + total;
  };
  const review = async auth => {
    try {
      // Subscribe before the new tab navigates. No permanent account link.
      const connection = auth.connect();
      status.textContent = words.waiting;
      const token = await connection;
      if (!active()) return;
      body.replaceChildren();
      progress(words.matching)(0, tracks.length);
      const { ids, included, missing, duplicates } = await preparePlaylist(tracks, token, signal, progress(words.matching));
      if (!active()) return;
      status.textContent = ids.length ? words.count + " · " + tracks.length : words.nothing;
      if (duplicates) body.append(node("p", words.duplicates + " · " + duplicates));
      for (const [label, rows] of [[words.confirmed, included], [words.missing, missing]]) {
        if (!rows.length) continue;
        const details = node("details"), list = node("ul");
        for (const track of rows) list.append(node("li", track.artist + " — " + track.song));
        details.append(node("summary", label + " · " + rows.length), list);
        body.append(details);
      }
      if (!ids.length) return;
      const create = node("button", words.create);
      create.type = "button";
      create.onclick = async () => {
        if (!active() || writing) return;
        create.disabled = true;
        writing = true;
        action();
        progress(words.saving)(0, ids.length);
        try {
          const { id, added } = await createPlaylist(ids, token, signal, progress(words.saving));
          if (!active()) return;
          status.textContent = words.done + " · " + added;
          showPlaylist(id);
        } catch (error) { fail(error); }
        finally { writing = false; }
      };
      action(create);
    } catch (error) { fail(error); }
  };
  body.append(node("p", words.about), node("p", words.share));
  action();
  dialog.showModal();
  authorization(signal).then(auth => {
    if (!active()) return;
    status.textContent = words.count + " · " + tracks.length;
    const go = link(words.connect, auth.url);
    let connecting = false;
    go.onclick = () => {
      if (!active() || connecting) return false;
      connecting = true;
      void review(auth);
      setTimeout(() => { if (go.isConnected) action(); }, 0);
    };
    action(go);
  }).catch(fail);
}
