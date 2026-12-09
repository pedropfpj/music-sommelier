// Audit traffic policy only. Does not change app/provider flags or responses.
// Media CDNs remain separate from metadata APIs, including Apple's audio host.
export function recordingAuditRequestPolicy({ url, method = 'GET', resourceType = '', origin, allowLookups = false, disabledProviders = [], researchPaused = {} }) {
  const target = new URL(url), host = target.hostname.toLowerCase();
  const appEndpoint = target.origin === origin ? (target.pathname === '/api/music' ? target.searchParams.get('route') : target.pathname.match(/^\/api\/([a-z-]+)$/)?.[1]) : '';
  const deezerAPI = host === 'api.deezer.com';
  const deezerAudio = /(^|\.)dzcdn\.net$/.test(host) &&
    (/(?:^|[.-])preview(?:[.-]|$)/.test(host) || resourceType === 'media' || /(?:^|\/)stream(?:[/.]|$)|\.(?:mp3|m4a|aac|ogg|opus|flac|wav)$/i.test(target.pathname));
  if (disabledProviders.includes('deezer') && (deezerAPI || deezerAudio || appEndpoint === 'deezer-preview')) {
    return { blocked: true, reason: 'provider_explicitly_disabled', provider: 'deezer', kind: deezerAudio ? 'audio' : 'metadata' };
  }
  const paused = value => value === true || value?.paused === true;
  const applePaused = paused(researchPaused.itunes) || paused(researchPaused.apple_music);
  const appleMetadata = host === 'itunes.apple.com' || host === 'api.music.apple.com';
  const appMetadata = ['track-metadata', 'cover-art'].includes(appEndpoint);
  if (appleMetadata && applePaused) {
    return { blocked: true, reason: 'provider_research_paused', provider: 'apple_metadata', kind: 'metadata' };
  }
  // The backend metadata resolver may consult Apple. Fail closed while the
  // shared research pause is active, even if optional read-only lookups are on.
  if (appEndpoint === 'track-metadata' && applePaused) {
    return { blocked: true, reason: 'provider_research_paused', provider: 'app_metadata', kind: 'metadata' };
  }
  if (!allowLookups && (appleMetadata || appMetadata)) {
    return { blocked: true, reason: 'dynamic_metadata_lookup_disabled', provider: appleMetadata ? 'apple_metadata' : 'app_metadata', kind: 'metadata' };
  }
  if (appleMetadata) {
    const readOnlyPath = host === 'itunes.apple.com' ? /^\/(?:search|lookup)\/?$/.test(target.pathname) : /^\/v1\/catalog\/[a-z]{2}(?:\/|$)/i.test(target.pathname);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) || !readOnlyPath || target.protocol !== 'https:' || target.username || target.password || target.port) {
      return { blocked: true, reason: 'metadata_endpoint_not_read_only', provider: 'apple_metadata', kind: 'metadata' };
    }
  }
  // Hosted older builds can consult Deezer inside their cover resolver. Until
  // the backend contract itself is verified, do not send that audit request.
  if (appEndpoint === 'cover-art' && disabledProviders.includes('deezer')) {
    return { blocked: true, reason: 'cover_resolver_disabled_provider_not_proven', provider: 'app_metadata', kind: 'metadata' };
  }
  if ((appleMetadata || appMetadata) && !['GET', 'HEAD', 'OPTIONS', 'POST'].includes(method)) {
    return { blocked: true, reason: 'unsupported_metadata_method', provider: 'metadata', kind: 'metadata' };
  }
  return null;
}
