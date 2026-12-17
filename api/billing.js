const { resolveAccessContext } = require("../lib/api/_access-control");
const {
  createCheckout,
  createPortal,
  publicBillingError,
  publicPlans,
  verifyAppleTransactionForAccess
} = require("../lib/api/_billing-store");
const { sendJson } = require("../lib/api/_music-apis");
const { allowedOrigin, requestBodyTooLarge, setCorsHeaders } = require("../lib/api/_request-security");

const METHODS = ["GET", "POST", "OPTIONS"];

function route(req) {
  const queryValue = Array.isArray(req?.query?.route) ? req.query.route[0] : req?.query?.route;
  if (queryValue) return String(queryValue).trim().toLowerCase();
  try { return new URL(req.url || "", `https://${req.headers?.host || "sonicsearch.app"}`).searchParams.get("route") || "plans"; }
  catch (_) { return "plans"; }
}

function requestOrigin(req) {
  return String(req?.headers?.origin || req?.headers?.referer || "").trim();
}

function billingBody(raw) {
  // The authenticated portal request has no body.
  if (raw == null || raw === "" || (Buffer.isBuffer(raw) && !raw.length)) return {};
  try {
    const body = typeof raw === "string" || Buffer.isBuffer(raw) ? JSON.parse(raw) : raw;
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch (_) { return null; }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") {
    setCorsHeaders(req, res, {
      originEnvNames: ["SONIC_MUSIC_ALLOWED_ORIGINS"],
      methods: METHODS,
      allowedHeaders: "Content-Type, Authorization, X-Sonic-Auth-Token"
    });
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!METHODS.includes(req.method)) {
    sendJson(req, res, 405, { ok: false, error: "method_not_allowed" }, METHODS);
    return;
  }
  if (!allowedOrigin(req, ["SONIC_MUSIC_ALLOWED_ORIGINS"])) {
    sendJson(req, res, 403, { ok: false, error: "origin_not_allowed" }, METHODS);
    return;
  }
  if (requestBodyTooLarge(req, 160000)) {
    sendJson(req, res, 413, { ok: false, error: "request_body_too_large" }, METHODS);
    return;
  }

  try {
    const action = route(req);
    if (req.method === "GET" && action === "plans") {
      sendJson(req, res, 200, await publicPlans(), METHODS);
      return;
    }
    if (req.method !== "POST") {
      sendJson(req, res, 405, { ok: false, error: "method_not_allowed" }, METHODS);
      return;
    }

    const body = billingBody(req.body);
    if (!body || (action === "checkout" && body.cadence !== undefined && !["monthly", "yearly"].includes(body.cadence))) {
      sendJson(req, res, 400, { ok: false, error: "invalid_body" }, METHODS);
      return;
    }
    const access = await resolveAccessContext(req, body, { includeMembership: true });
    if (!access.authenticated || !access.userId) {
      sendJson(req, res, 401, { ok: false, error: "login_required" }, METHODS);
      return;
    }

    if (action === "checkout") {
      const cadence = body.cadence === "yearly" ? "yearly" : "monthly";
      sendJson(req, res, 200, { ok: true, ...(await createCheckout(access, cadence, requestOrigin(req))) }, METHODS);
      return;
    }
    if (action === "portal") {
      sendJson(req, res, 200, { ok: true, ...(await createPortal(access, requestOrigin(req))) }, METHODS);
      return;
    }
    if (action === "apple-transaction") {
      const result = await verifyAppleTransactionForAccess(access, body.signedTransaction);
      sendJson(req, res, 200, { ok: true, ...result }, METHODS);
      return;
    }
    sendJson(req, res, 404, { ok: false, error: "billing_route_not_found" }, METHODS);
  } catch (error) {
    const { code, status } = publicBillingError(error);
    sendJson(req, res, status, { ok: false, error: code }, METHODS);
  }
};
