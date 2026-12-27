// Separate from app login. No third-party scripts, opener, persisted token or user data.
(() => {
  const params = new URLSearchParams(location.search);
  history.replaceState(null, "", location.pathname);
  const state = params.get("state");
  if (!/^[\w-]{43}$/.test(state) || params.getAll("state").length !== 1 || !window.BroadcastChannel) return;
  const channel = new BroadcastChannel("sonic-spotify-" + state);
  channel.onmessage = event => {
    if (event.data?.received !== true) return;
    channel.close();
    window.close();
  };
  channel.postMessage({ state, code: params.getAll("code").length === 1 ? params.get("code") : "", error: params.get("error") });
  setTimeout(() => channel.close(), 8000);
})();
