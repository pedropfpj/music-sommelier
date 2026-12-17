const { createHash } = require("node:crypto");
const { isIP } = require("node:net");

function envText(name, fallback = "") {
  const raw = String(process.env[name] || "").trim();
  return raw || fallback;
}

function envFlag(name, fallback = false) {
  const raw = envText(name).toLowerCase();
  if (!raw) return Boolean(fallback);
  return ["1", "true", "yes", "on", "enabled"].includes(raw);
}

const DEFAULT_NATIVE_APP_ALLOWED_ORIGINS = [
  "https://localhost",
  "capacitor://localhost",
  "ionic://localhost"
];

function envList(names = []) {
  return Array.from(new Set([...names, "SONIC_NATIVE_APP_ALLOWED_ORIGINS"]))
    .flatMap((name) => envText(name).split(","))
    .concat(DEFAULT_NATIVE_APP_ALLOWED_ORIGINS)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isProductionLike() {
  const runtime = [
    envText("VERCEL_ENV"),
    envText("NODE_ENV"),
    envText("SONIC_ENV")
  ].join(" ").toLowerCase();
  return /\bproduction\b/.test(runtime);
}

// An Origin is a serialized origin, not an arbitrary URL. Never echo paths,
// credentials, the opaque "null" origin, multiple origins or wildcard entries.
function normalizeOrigin(value) {
  if (typeof value !== "string" || value.length > 512 ||
      !/^(https?|capacitor|ionic):\/\/(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::\d{1,5})?\/?$/i.test(value)) return "";
  try {
    const url = new URL(value);
    return url.hostname ? `${url.protocol}//${url.host}`.toLowerCase() : "";
  } catch {
    return "";
  }
}

function trustedOrigin(req, originEnvNames) {
  const origin = normalizeOrigin(req?.headers?.origin);
  if (!origin) return "";
  const host = req?.headers?.host;
  if (typeof host === "string") {
    if (origin === normalizeOrigin(`https://${host}`)) return origin;
    if (!isProductionLike() && origin === normalizeOrigin(`http://${host}`)) return origin;
  }
  if (!isProductionLike() && origin === "http://localhost") return origin;
  return envList(originEnvNames).some(value => normalizeOrigin(value) === origin) ? origin : "";
}

function allowedOrigin(req, originEnvNames = []) {
  const headers = req?.headers || {};
  if (headers.origin !== undefined) return Boolean(trustedOrigin(req, originEnvNames));
  // Browser fetches on the same origin may omit Origin. A sibling site
  // still needs its own entry in the explicit allowlist above.
  const site = String(headers["sec-fetch-site"] || "").trim().toLowerCase();
  if (site === "same-origin") return true;
  if (site === "cross-site" || site === "same-site") return false;
  return envFlag("SONIC_ALLOW_ORIGINLESS_REQUESTS", !isProductionLike());
}

function setCorsHeaders(req, res, {
  originEnvNames = [],
  methods = ["POST", "OPTIONS"],
  allowedHeaders = "Content-Type, Authorization"
} = {}) {
  const origin = trustedOrigin(req, originEnvNames);
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  const vary = String(res.getHeader?.("Vary") || "").split(",").map(item => item.trim()).filter(Boolean);
  if (!vary.some(value => value === "*" || value.toLowerCase() === "origin")) vary.push("Origin");
  res.setHeader("Vary", vary.join(", "));
  res.setHeader("Access-Control-Allow-Methods", methods.join(", "));
  res.setHeader("Access-Control-Allow-Headers", allowedHeaders);
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Keep explicit cache policy on the public catalog and news feeds.
  if (res.hasHeader && !res.hasHeader("Cache-Control")) res.setHeader("Cache-Control", "private, no-store");
}

function requestBodyTooLarge(req, maxBytes = 0) {
  const limit = Math.max(0, Number(maxBytes) || 0);
  if (!limit) return false;
  const length = req?.headers?.["content-length"];
  if (length !== undefined && (Array.isArray(length) || !/^\d+$/.test(String(length)) ||
      Number(length) > limit || req.headers["transfer-encoding"] !== undefined)) return true;
  // The platform may expose a parsed body even for chunked requests.
  // Check both the wire length and the available payload in UTF-8 bytes.
  try {
    const body = req?.body;
    if (body == null) return false;
    if (ArrayBuffer.isView(body) || body instanceof ArrayBuffer) return body.byteLength > limit;
    if (typeof body === "string") return Buffer.byteLength(body) > limit;
    return Buffer.byteLength(JSON.stringify(body)) > limit;
  } catch {
    // A body that cannot be safely inspected must not reach a paid API.
    return true;
  }
}

function canonicalIp(value) {
  if (typeof value !== "string" || value.includes("%")) return "";
  const ip = value.trim();
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return "";
  const normalized = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(normalized);
  if (!mapped) return normalized;
  const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

function rateLimitClientKey(req) {
  // Only the deployed edge is trusted to set the address. The browser's
  // User-Agent is not an identity and must not reset a budget.
  const onVercel = envFlag("VERCEL") || ["production", "preview"].includes(envText("VERCEL_ENV"));
  const headers = req?.headers || {};
  let ip = "";
  if (onVercel) {
    ip = canonicalIp(headers["x-vercel-forwarded-for"]) ||
      canonicalIp(headers["x-forwarded-for"]) || canonicalIp(headers["x-real-ip"]);
  } else {
    ip = canonicalIp(req?.socket?.remoteAddress) || canonicalIp(req?.connection?.remoteAddress);
  }
  return ip ? createHash("sha256").update(`sonic:ip:${ip}`).digest("hex") : "";
}

module.exports = {
  allowedOrigin,
  isProductionLike,
  rateLimitClientKey,
  requestBodyTooLarge,
  setCorsHeaders
};
