const { envFlag, envText, requireMusicApi, sendJson } = require("../lib/api/_music-apis");
const { cleanBaseUrl, cleanSupabaseAuthUrl, requestOrigin, providerRedirect } = require("../lib/api/_social-oauth");

function configuredSocialProviders() {
  const raw = envText("SONIC_SOCIAL_PROVIDERS") || "google,apple";
  const providers = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => ["google", "apple"].includes(entry));
  return Array.from(new Set(providers.length ? providers : ["google", "apple"]));
}

async function providerAvailable({ provider, supabaseAuthUrl, redirectTo }) {
  const params = new URLSearchParams({
    provider,
    redirect_to: redirectTo
  });
  try {
    return Boolean(await providerRedirect(supabaseAuthUrl, params, 3500));
  } catch {
    // A temporary outage should not hide the sign-in button.
    return true;
  }
}

async function availableSocialProviders({ providers, supabaseAuthUrl, redirectTo }) {
  if (!envFlag("SONIC_SOCIAL_VALIDATE_PROVIDERS", true)) return providers;
  const checks = await Promise.all(
    providers.map(async (provider) => ({
      provider,
      available: await providerAvailable({ provider, supabaseAuthUrl, redirectTo })
    }))
  );
  return checks
    .filter((check) => check.available)
    .map((check) => check.provider);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  const methods = ["GET", "OPTIONS"];
  if (!requireMusicApi(req, res, {
    methods: ["GET"],
    feature: "social-config",
    enabledEnv: "SONIC_SOCIAL_CONFIG_ROUTE_ENABLED",
    defaultEnabled: true,
    allowGlobalFallback: false
  })) return;

  // A browser PKCE client needs only the public app identifier. Keep the
  // catalog search secret and the sign-in provider configuration separate.
  if (req.query?.feature === "spotify-playlist") {
    const id = envText("SONIC_SPOTIFY_PLAYLIST_CLIENT_ID") || envText("SPOTIFY_CLIENT_ID") || envText("SONIC_SPOTIFY_CLIENT_ID");
    const enabled = envFlag("SONIC_SPOTIFY_ENABLED", true) &&
      envFlag("SONIC_SPOTIFY_PLAYLIST_ENABLED", true) && /^[a-zA-Z0-9]{32}$/.test(id);
    return sendJson(req, res, 200, enabled ? { enabled, clientId: id } : { enabled }, methods);
  }

  const supabaseUrl = cleanBaseUrl(envText("SUPABASE_URL"));
  const supabaseAuthUrl = cleanSupabaseAuthUrl(envText("SUPABASE_AUTH_URL"), supabaseUrl);
  const supabaseAnonKey = envText("SUPABASE_ANON_KEY") || envText("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const enabled = envFlag("SONIC_SOCIAL_ENABLED", false) && Boolean(supabaseUrl && supabaseAuthUrl && supabaseAnonKey);
  const providers = enabled
    ? await availableSocialProviders({
      providers: configuredSocialProviders(),
      supabaseAuthUrl,
      redirectTo: requestOrigin(req)
    })
    : [];

  sendJson(req, res, 200, {
    ok: true,
    enabled,
    features: {
      publicProfiles: enabled && envFlag('SONIC_PUBLIC_PROFILES_ENABLED', false),
      friends: enabled && envFlag('SONIC_FRIENDS_ENABLED', false),
      friendMessages: enabled && envFlag('SONIC_FRIENDS_ENABLED', false) && envFlag('SONIC_FRIEND_MESSAGES_ENABLED', false),
      socialV2: enabled && envFlag('SONIC_SOCIAL_COMMENTS_ENABLED', false) && envFlag('SONIC_TRACK_VIDEO_SOCIAL_V2_ENABLED', false)
    },
    provider: "supabase",
    providers,
    supabaseUrl: enabled ? supabaseUrl : "",
    supabaseAuthUrl: enabled ? supabaseAuthUrl : "",
    supabaseAnonKey: enabled ? supabaseAnonKey : ""
  }, methods);
};
