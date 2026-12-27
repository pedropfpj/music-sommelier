import { spotifyTrackId, spotifyQuery } from "./spotify-match.js";
import { authorization, preparePlaylist, createPlaylist, playlistName, spotify } from "./spotify-playlist.js";

if (location.hostname !== "127.0.0.1") throw new Error("Apenas para uso local.");
const el = id => document.getElementById(id);
const source = el("source"), connect = el("connect"), create = el("create"), check = el("check");
const message = el("message"), result = el("result");
const controller = new AbortController(), signal = controller.signal;
const receipts = [];
let token = "", ids = [], tracks = [], account = "", busy = false;
window.addEventListener("pagehide", () => {
  controller.abort();
  token = "";
  source.value = "";
  ids = []; tracks = [];
}, { once: true });

const show = (where, label, rows) => {
  const block = el(where);
  block.hidden = !rows.length;
  block.querySelector("summary").textContent = label + " · " + rows.length;
  const list = block.querySelector("ol,ul");
  list.replaceChildren();
  for (const track of rows) {
    const item = document.createElement("li");
    item.textContent = track.artist + " — " + track.song;
    list.append(item);
  }
};
const problem = err => ({
  unavailable: "Falta configurar o identificador do app Spotify.",
  denied: "Autorização cancelada.", expired: "Autorização expirada.",
  quota: "O Spotify limitou as consultas. Aguarde antes de tentar novamente.",
  access: "O Spotify não liberou acesso para esta conta.",
  mismatch: "Os dados devolvidos não conferem com a playlist esperada.",
  browser: "Este navegador não oferece os recursos para a conexão."
})[err?.kind] || "Não foi possível confirmar a resposta do Spotify.";
const ensure = ok => { if (!ok) throw Object.assign(new Error(), { kind: "mismatch" }); };
function likedTracks(data) {
  const rows = data?.data?.progress?.likedTrackHistory;
  if (data?.app !== "sonic-search-profile-backup" || !Array.isArray(rows) || rows.length > 80) throw Error();
  const text = value => typeof value === "string" ? value.trim() : "";
  return rows.map(row => {
    const song = text(row?.song), artist = text(row?.artist);
    if (!song || !artist) throw Error();
    return { song, artist, isrc: text(row.isrc), spotifyUrl: text(row.spotifyUrl) };
  });
}
source.onchange = async () => {
  if (source.disabled || busy) return;
  const file = source.files[0];
  connect.hidden = true;
  tracks = [];
  el("info").textContent = "";
  if (!file) return;
  source.disabled = true;
  try {
    if (file.size > 16 * 1024 * 1024) throw Error();
    tracks = likedTracks(JSON.parse(await file.text()));
    const direct = tracks.filter(spotifyTrackId);
    const queries = tracks.filter(row => !spotifyTrackId(row)).map(spotifyQuery);
    el("info").textContent = tracks.length
      ? tracks.length + " curtidas · " + new Set(direct.map(spotifyTrackId)).size +
        " links de faixa distintos · " + queries.length + " para buscar no Spotify."
      : "Esta cópia não contém curtidas.";
  } catch {
    el("info").textContent = "Escolha uma cópia válida do perfil do Sonic Search.";
  } finally {
    source.value = "";
    source.disabled = false;
  }
  connect.hidden = !(connect.hasAttribute("href") && tracks.length);
};
async function setup() {
  try {
    const auth = await authorization(signal, { verifyPrivate: true });
    connect.href = auth.url;
    connect.hidden = !tracks.length;
    message.textContent = "Conexão configurada.";
    connect.onclick = () => {
      if (busy || !tracks.length || token) return false;
      busy = true;
      source.disabled = true;
      const pending = auth.connect();
      message.textContent = "Autorize no Spotify e volte a esta aba.";
      setTimeout(() => { connect.hidden = true; connect.removeAttribute("href"); }, 0);
      void match(pending);
    };
  } catch (err) { message.textContent = problem(err); }
}
async function match(pending) {
  try {
    token = await pending;
    const matched = await preparePlaylist(tracks, token, signal, (n, total) => {
      message.textContent = "Conferindo " + n + " de " + total + " no Spotify…";
    });
    ids = matched.ids;
    show("details", "Faixas para enviar", matched.included);
    show("missing", "Sem correspondência segura", matched.missing);
    message.textContent = ids.length
      ? ids.length + " para enviar · " + matched.duplicates + " duplicadas ignoradas."
      : "Nenhuma correspondência segura. Nenhuma playlist criada.";
    create.disabled = !ids.length;
  } catch (err) { message.textContent = problem(err) + " Nenhuma playlist criada. Recarregue para tentar novamente."; }
  finally { busy = false; }
}

async function verify() {
  // Only re-read the playlists acknowledged in this tab. Never follow API pagination URLs.
  for (const record of receipts) {
    const base = "/playlists/" + record.id;
    const meta = await spotify(base + "?fields=id,name,public,owner(id),snapshot_id", token, signal);
    ensure(meta.id === record.id && meta.public === false && meta.name === playlistName && meta.owner?.id);
    ensure(!account || account === meta.owner.id);
    account = meta.owner.id;
    ensure(meta.snapshot_id && (!record.snapshot || record.snapshot === meta.snapshot_id));
    const actual = [];
    while (actual.length < ids.length) {
      const page = await spotify(base + "/items?limit=50&offset=" + actual.length, token, signal);
      ensure(page.total === ids.length && page.offset === actual.length && Array.isArray(page.items) && page.items.length);
      for (const row of page.items) actual.push((row?.item || row?.track)?.id);
    }
    ensure(actual.length === ids.length && actual.every((id, index) => ids[index] === id));
    record.snapshot = meta.snapshot_id;
  }
}

async function run(write) {
  if (busy || !ids.length || !token || (write && (receipts.length >= 2 || create.disabled))) return;
  busy = true;
  create.disabled = true;
  check.hidden = true;
  let reading = false;
  try {
    if (write) {
      result.textContent = "Criando playlist privada…";
      const info = await createPlaylist(ids, token, signal);
      const item = document.createElement("li"), a = document.createElement("a");
      a.href = "https://open.spotify.com/playlist/" + info.id;
      a.textContent = "Abrir no Spotify · " + info.id;
      a.target = "_blank"; a.rel = "noopener noreferrer";
      item.append(a); el("receipts").append(item);
      receipts.push(info);
    }
    reading = true;
    result.textContent = "Conferindo diretamente no Spotify…";
    await verify();
    if (receipts.length === 1) {
      result.textContent = "Primeira playlist privada confirmada · " + ids.length + " faixas na ordem esperada.";
      create.textContent = "Criar segunda playlist privada";
      create.disabled = false;
    } else {
      ensure(receipts.length === 2 && receipts[0].id !== receipts[1].id);
      result.textContent = "Duas playlists privadas distintas · " + ids.length + " faixas em cada, mesma conta e ordem. A primeira permaneceu intacta.";
      create.hidden = true;
      token = "";
    }
  } catch (err) {
    check.hidden = !reading;
    result.textContent = problem(err) + (reading ? " Refaça somente a leitura." : " Verifique no Spotify antes de outro envio. Não repetimos a criação.");
    if (err.playlistId) result.textContent += " Lista parcial " + err.playlistId + " · " + err.added + " faixas confirmadas.";
  } finally { busy = false; }
}
create.onclick = () => run(true);
check.onclick = () => run(false);
setup();
