const { envFlag, envText } = require("./_music-apis");
const { isProductionLike } = require("./_request-security");

const canonical = "https://sonicsearch.app";
const maxBytes = 64 * 1024;

function localHost(host) {
  return !isProductionLike() && !envFlag("VERCEL") && envText("VERCEL_ENV") !== "preview" &&
    /^(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(host);
}

function cleanBaseUrl(value = "", fallback = "") {
  const raw = (value || fallback).trim();
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?\/?$/i.test(raw)) return "";
  try {
    const url = new URL(raw);
    if (localHost(url.host)) return url.origin;
    return url.protocol === "https:" && !url.port ? url.origin : "";
  } catch {
    return "";
  }
}

function cleanSupabaseAuthUrl(value, fallback) {
  const auth = cleanBaseUrl(value, fallback);
  return auth === "https://auth.sonicsearch.app" ? fallback : auth;
}

// A Host header can select an existing origin. It cannot add one.
function webOrigins() {
  const origins = new Set([canonical, "https://www.sonicsearch.app"]);
  for (const key of ["VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"]) {
    const host = envText(key).toLowerCase();
    if (/^[a-z0-9.-]+\.vercel\.app$/.test(host)) origins.add("https://" + host);
  }
  return origins;
}

function requestOrigin(req) {
  const host = String(req.headers?.host || "").toLowerCase();
  if (localHost(host)) return cleanBaseUrl("http://" + host) || canonical;
  const origin = "https://" + host;
  return webOrigins().has(origin) ? origin : canonical;
}

function safeRedirectTo(req, requested) {
  const fallback = requestOrigin(req);
  if (!requested || requested.length > 2048 || /[\x00-\x20\\\x7f]/.test(requested)) return fallback;
  const extra = envText("SONIC_SOCIAL_ALLOWED_REDIRECTS").split(",").map(entry => entry.trim());
  if (requested === "sonicsearch://auth/callback") return requested;
  try {
    const url = new URL(requested);
    if (url.username || url.password) return fallback;
    if (extra.includes(requested) && (url.protocol === "https:" ||
        (/^[a-z][a-z0-9+.-]*:\/\//i.test(requested) &&
        !["http:", "file:", "javascript:", "data:", "blob:"].includes(url.protocol)))) return requested;
    if (webOrigins().has(url.origin) && url.protocol === "https:") return url.href;
    if (localHost(url.host) && ["https:", "http:"].includes(url.protocol)) return url.href;
  } catch {
    return fallback;
  }
  return fallback;
}

async function readRedirect(response) {
  const location = response.headers.get("location");
  const validStatus = response.status >= 200 && response.status < 400;
  if (location || !validStatus || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return validStatus && location && location.length <= maxBytes ? location : "";
  }
  if (!response.body) return "";
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) return "";
    chunks.push(chunk);
  }
  const match = Buffer.concat(chunks, bytes).toString("utf8").match(/href=["']([^"']+)["']/i);
  return match ? match[1].replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"') : "";
}

async function providerRedirect(authOrigin, params, timeout = 6000) {
  const provider = params.get("provider");
  const expected = provider === "apple" ? "https://appleid.apple.com" : "https://accounts.google.com";
  const response = await fetch(authOrigin + "/auth/v1/authorize?" + params.toString(), {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
    headers: { Accept: "text/plain, text/html;q=0.9, */*;q=0.8" }
  });
  const location = await readRedirect(response);
  if (!location || /[\x00-\x20\\\x7f]/.test(location)) return "";
  try {
    const url = new URL(location);
    return url.protocol === "https:" && url.origin === expected && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

module.exports = { cleanBaseUrl, cleanSupabaseAuthUrl, requestOrigin, safeRedirectTo, providerRedirect };
