const { envFlag, envText, requireMusicApi, sendJson } = require("../lib/api/_music-apis");
const { cleanBaseUrl, cleanSupabaseAuthUrl, safeRedirectTo, providerRedirect } = require("../lib/api/_social-oauth");

function queryValue(req, key) {
  const value = req.query?.[key];
  if (Array.isArray(value)) return String(value[0] || "").trim();
  return String(value || "").trim();
}

function safeOauthState(value = "") {
  const clean = String(value || "").trim();
  return /^[A-Za-z0-9._~-]{8,160}$/.test(clean) ? clean : "";
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  const methods = ["GET", "OPTIONS"];
  if (!requireMusicApi(req, res, {
    methods: ["GET"],
    feature: "social-oauth-url",
    enabledEnv: "SONIC_SOCIAL_OAUTH_ROUTE_ENABLED",
    defaultEnabled: true,
    allowGlobalFallback: false
  })) return;

  const provider = queryValue(req, "provider") || "google";
  if (!["google", "apple"].includes(provider)) {
    sendJson(req, res, 400, { ok: false, error: "unsupported_provider" }, methods);
    return;
  }

  const supabaseUrl = cleanBaseUrl(envText("SUPABASE_URL"));
  const supabaseAuthUrl = cleanSupabaseAuthUrl(envText("SUPABASE_AUTH_URL"), supabaseUrl);
  const supabaseAnonKey = envText("SUPABASE_ANON_KEY") || envText("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const enabled = envFlag("SONIC_SOCIAL_ENABLED", false) && Boolean(supabaseUrl && supabaseAuthUrl && supabaseAnonKey);
  if (!enabled) {
    sendJson(req, res, 503, { ok: false, error: "social_auth_not_configured" }, methods);
    return;
  }

  const params = new URLSearchParams({
    provider,
    redirect_to: safeRedirectTo(req, queryValue(req, "redirect_to"))
  });
  const challenge = queryValue(req, "code_challenge");
  const method = queryValue(req, "code_challenge_method").toUpperCase();
  const state = queryValue(req, "state");
  const hasPkce = Object.hasOwn(req.query || {}, "code_challenge") || Object.hasOwn(req.query || {}, "code_challenge_method");
  if ((hasPkce && (method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge))) || (state && !safeOauthState(state))) {
    sendJson(req, res, 400, { ok: false, error: "invalid_oauth_parameters" }, methods);
    return;
  }
  if (hasPkce) {
    params.set("code_challenge", challenge);
    params.set("code_challenge_method", method);
  }
  if (state) params.set("state", state);
  try {
    const location = await providerRedirect(supabaseAuthUrl, params);
    if (!location) {
      sendJson(req, res, 502, { ok: false, error: "missing_" + provider + "_redirect" }, methods);
      return;
    }
    if (queryValue(req, "redirect") === "1" || queryValue(req, "mode") === "redirect") {
      res.statusCode = 302;
      res.setHeader("Location", location);
      res.end();
      return;
    }
    sendJson(req, res, 200, { ok: true, provider, url: location }, methods);
  } catch {
    sendJson(req, res, 502, { ok: false, error: "oauth_url_failed" }, methods);
  }
};
