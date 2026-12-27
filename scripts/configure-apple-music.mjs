// Run from the local project with an Apple Media Services key enabled for MusicKit.
// node scripts/configure-apple-music.mjs TEAM_ID KEY_ID /path/to/AuthKey.p8
// Only the developer token goes into .env.local, after a live metadata check.
import { createPrivateKey, sign } from "node:crypto";
import { readFile, writeFile, rename, lstat, unlink } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function signAppleMusicToken(teamId, keyId, privateKey, now = Math.floor(Date.now() / 1000)) {
  if (![teamId, keyId].every(id => /^[A-Z0-9]{10}$/.test(id))) throw new Error("invalid_ids");
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new Error("invalid_key");
  const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
  const exp = now + 90 * 86400;
  const body = encode({ alg: "ES256", kid: keyId }) + "." + encode({ iss: teamId, iat: now, exp });
  const signature = sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" });
  return { token: body + "." + signature.toString("base64url"), exp };
}

export async function checkCatalogAccess(token, country) {
  if (!/^[a-z]{2}$/.test(country)) throw new Error("invalid_storefront");
  const url = new URL("https://api.music.apple.com/v1/catalog/" + country + "/search");
  url.search = new URLSearchParams({ types: "songs", term: "samba", limit: "5" });
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(9000),
    headers: { Authorization: "Bearer " + token, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("apple_status_" + response.status);
  const songs = (await response.json()).results?.songs?.data;
  if (!Array.isArray(songs) || !songs.some(r => r.type === "songs" && r.attributes?.previews?.[0]?.url && r.attributes.artwork?.url)) {
    throw new Error("no_preview_metadata");
  }
}

export async function storeLocalToken(file, token) {
  const info = await lstat(file).catch(e => { if (e.code !== "ENOENT") throw e; });
  if (info && !info.isFile()) throw new Error("invalid_env");
  const current = info ? await readFile(file, "utf8") : "";
  const entry = "SONIC_APPLE_MUSIC_DEVELOPER_TOKEN=" + token;
  const matches = /^\s*(?:export\s+)?SONIC_APPLE_MUSIC_DEVELOPER_TOKEN[ \t]*=.*$/gm;
  if ((current.match(matches) || []).length > 1) throw new Error("duplicate_entries");
  const updated = current.match(matches) ? current.replace(matches, () => entry) :
    current + (current && !current.endsWith("\n") ? "\n" : "") + entry + "\n";
  const tmp = new URL(".env.local." + process.pid + ".tmp", file);
  await writeFile(tmp, updated, { mode: 0o600, flag: "wx" });
  try { await rename(tmp, file); }
  catch (error) { await unlink(tmp); throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [team, keyId, path] = process.argv.slice(2);
    const { token, exp } = signAppleMusicToken(team, keyId, await readFile(path));
    await checkCatalogAccess(token, process.env.SONIC_APPLE_MUSIC_STOREFRONT || "br");
    await storeLocalToken(new URL("../.env.local", import.meta.url), token);
    console.log("Acesso ao catálogo confirmado. Token local válido até", new Date(exp * 1000).toISOString());
  } catch (error) {
    console.error("Configuração não concluída.", /^apple_status_\d+$/.test(error.message) ? error.message : "Confira a chave MusicKit, a equipe, o arquivo de configuração e o acesso à Apple.");
    process.exitCode = 1;
  }
}
