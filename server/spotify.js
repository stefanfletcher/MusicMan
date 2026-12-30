// spotify.js - the host's Spotify link (M1, M5, M13, X7). Server side only.
// Tokens never leave the laptop: the music screen (127.0.0.1) asks for one for
// Spotify's browser player, and no player page, the host's included, ever gets one.
//
// Sign-in from the host's phone (M1, Proposed, slice 2 spike):
//   phone -> /spotify/login -> Spotify -> GitHub Pages bounce page -> /spotify/callback on the laptop.
// Spotify only returns to HTTPS or loopback addresses (checked 4 December 2026,
// verify against current Spotify docs), hence the bounce page.

const crypto = require('crypto');

const SCOPES = [
  'streaming',                  // browser player on the music screen
  'user-read-email',            // needed by the browser player
  'user-read-private',          // needed by the browser player, and shows Premium
  'user-read-playback-state',   // read progress to time the clip
  'user-modify-playback-state', // play and pause
].join(' ');

// R2: 10.0 s, tolerance 0.5 s. Pause 200 ms early, because measured clips ran long (step 2 spike).
const CLIP_MS = 14800; // R2: 15-second clip, paused just before the round's 15 s timer ends
const TEST_TRACK = 'spotify:track:003vvx7Niy0yvhvHt4a68B'; // slice 2 test clip only

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64url = (buf) => Buffer.from(buf).toString('base64url');

function createSpotify({ clientId, redirectUri }) {
  let auth = null;     // { access, refresh, expiresAt }
  let pending = null;  // { state, verifier, playerId } during sign-in

  // The bounce page reads the laptop's return address from the state (bounce/index.html).
  function loginUrl({ playerId, returnTo }) {
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(JSON.stringify({ r: returnTo })) + '.' + b64url(crypto.randomBytes(16));
    pending = { state, verifier, playerId };
    const q = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
      show_dialog: 'true', // let the host pick the right account
    });
    return 'https://accounts.spotify.com/authorize?' + q;
  }

  async function tokenRequest(params) {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...params }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error('Spotify token error: ' + (j.error_description || j.error || res.status));
    auth = {
      access: j.access_token,
      refresh: j.refresh_token || (auth && auth.refresh),
      expiresAt: Date.now() + (j.expires_in - 60) * 1000,
    };
  }

  // Returns the player id of the host who signed in. Throws on a bad or old state.
  async function finishLogin({ code, state }) {
    if (!pending || state !== pending.state) throw new Error('state_mismatch');
    const { verifier, playerId } = pending;
    pending = null;
    await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
    return playerId;
  }

  async function accessToken() {
    if (!auth) throw new Error('not_signed_in');
    if (Date.now() > auth.expiresAt) await tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refresh });
    return auth.access;
  }

  async function api(method, path, body) {
    const res = await fetch('https://api.spotify.com/v1' + path, {
      method,
      headers: { Authorization: 'Bearer ' + (await accessToken()), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const text = await res.text();
    if (!res.ok) throw new Error(`Spotify ${method} ${path} -> ${res.status}`);
    try { return text ? JSON.parse(text) : null; } catch { return null; }
  }

  // Proposed: remember who signed in (name and plan only) so the host can see which account Spotify used.
  let who = null;
  async function isPremium() {
    const me = await api('GET', '/me');
    who = me ? { name: String(me.display_name || me.id || '').slice(0, 40), plan: String(me.product || 'unknown') } : null;
    // Proposed (18 December 2026): Spotify sometimes sends no plan at all for an app in Development Mode
    // (verify against current Spotify docs). Only a plan that is present and not Premium is refused.
    // If the account really is free, the laptop's browser player fails to connect, and the host is told.
    return !!me && (!me.product || me.product === 'premium');
  }

  // A newer clip replaces an older one: the older one then neither pauses nor fails (test clip replays).
  let clipGen = 0;

  // M5: one track on its own, from position 0, paused 15 s after the audio really starts.
  // Returns timings only, never track details (R3).
  async function playClip(deviceId, uri, onStarted = () => {}) {
    const q = '?device_id=' + encodeURIComponent(deviceId);
    const gen = ++clipGen;
    const replaced = () => gen !== clipGen;
    const t0 = Date.now();
    await api('PUT', '/me/player/play' + q, { uris: [uri], position_ms: 0 });
    let startedAt = null;
    while (Date.now() - t0 < 5000) {
      if (replaced()) return { replaced: true };
      const s = await api('GET', '/me/player');
      if (s && s.is_playing && s.item && s.item.uri === uri && s.progress_ms > 0) {
        startedAt = Date.now() - s.progress_ms;
        break;
      }
      await sleep(150);
    }
    if (!startedAt) {
      if (replaced()) return { replaced: true };
      await api('PUT', '/me/player/pause' + q).catch(() => {});
      throw new Error('playback_did_not_start');
    }
    onStarted(startedAt);
    await sleep(Math.max(0, startedAt + CLIP_MS - Date.now()));
    if (replaced()) return { replaced: true };
    await api('PUT', '/me/player/pause' + q);
    return { startMs: startedAt - t0 };
  }

  return {
    loginUrl,
    finishLogin,
    accessToken,
    isPremium,
    who: () => who,
    playClip,
    signedIn: () => !!auth,
    signOut: () => { auth = null; pending = null; },
  };
}

module.exports = { createSpotify, TEST_TRACK, CLIP_MS };
