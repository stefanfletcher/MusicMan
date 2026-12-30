// I Am the Music Man: step 2 Spotify playback spike (covers M1, M5, M13, R2, X7)
//
// Starts one track at position 0 on the host's device and pauses it 10 s after
// audio really starts. Route A plays inside this page (laptop, Web Playback SDK).
// Route B controls the Spotify app on a phone through the Web API.
//
// Needs Node 18 or later. No packages.
//   macOS/Linux:  SPOTIFY_CLIENT_ID=yourid node spotify-spike.js
//   Windows:      $env:SPOTIFY_CLIENT_ID="yourid"; node spotify-spike.js
// Optional: TRACK_URI=spotify:track:... to test a different song.
//
// Listening test (step 3): if playlist.json from playlist-spike.js is in this
// folder, section C plays its songs in order and lets you rate each intro.
// Ratings are saved to listening-test.json.
//
// Spike only: the token is kept in memory and served to the host page, and the
// server listens on your home network so the phone can reach it. Do not deploy.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const PORT = Number(process.env.PORT || 8888);
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`; // must match the dashboard exactly
const TRACK_URI = process.env.TRACK_URI || 'spotify:track:003vvx7Niy0yvhvHt4a68B'; // Proposed default, swap freely
// R2: 10.0 s, tolerance 0.5 s. Proposed: pause 200 ms early, because measured
// clips ran long (laptop avg 10166 ms, phone avg 10342 ms, 4 Dec 2026).
const CLIP_MS = 9800;
const SCOPES = [
  'streaming',                   // Web Playback SDK (route A)
  'user-read-email',             // required by the SDK
  'user-read-private',           // required by the SDK
  'user-read-playback-state',    // list devices, read progress
  'user-modify-playback-state',  // play and pause
].join(' ');

if (!CLIENT_ID) {
  console.error('Set SPOTIFY_CLIENT_ID first (from your Spotify developer dashboard).');
  process.exit(1);
}

let auth = null;    // { access, refresh, expiresAt }
let pending = null; // { verifier, state } during sign-in

const b64url = (buf) => buf.toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Authorization Code flow with PKCE (M1, X7) ----
async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error('Token error: ' + JSON.stringify(j));
  auth = {
    access: j.access_token,
    refresh: j.refresh_token || (auth && auth.refresh),
    expiresAt: Date.now() + (j.expires_in - 60) * 1000,
  };
}

async function accessToken() {
  if (!auth) throw new Error('Not signed in. Open /login on the laptop first.');
  if (Date.now() > auth.expiresAt) {
    await tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refresh });
  }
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
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  // Play and pause may reply with a plain ID string instead of JSON or an empty body.
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

// ---- One clip (M5, R2) ----
// Start at position 0, wait until Spotify reports progress, then pause 10 s after
// the real start. Returns timings only, never track details (R3).
async function playClip(deviceId, uri = TRACK_URI) {
  const q = '?device_id=' + encodeURIComponent(deviceId);
  const t0 = Date.now();

  // Single track URI, no playlist or album context (M5).
  await api('PUT', '/me/player/play' + q, { uris: [uri], position_ms: 0 });
  const ackMs = Date.now() - t0;

  let startedAt = null;
  while (Date.now() - t0 < 5000) {
    const s = await api('GET', '/me/player');
    if (s && s.is_playing && s.item && s.item.uri === uri && s.progress_ms > 0) {
      startedAt = Date.now() - s.progress_ms; // estimated moment audio began
      break;
    }
    await sleep(150);
  }
  if (!startedAt) {
    await api('PUT', '/me/player/pause' + q).catch(() => {});
    throw new Error('Playback did not start within 5 s');
  }

  await sleep(Math.max(0, startedAt + CLIP_MS - Date.now()));
  await api('PUT', '/me/player/pause' + q);
  const after = await api('GET', '/me/player');

  return {
    ackMs,                                   // Spotify accepted the play command
    startMs: startedAt - t0,                 // target: 1500 or less (brief)
    clipMs: after ? after.progress_ms : null, // target: 9500 to 10500 (R2)
  };
}

// ---- Listening test helpers ----
let testIndex = 0;
function loadPlaylist() {
  try { return JSON.parse(fs.readFileSync('playlist.json', 'utf8')); } catch { return []; }
}
function loadRatings() {
  try { return JSON.parse(fs.readFileSync('listening-test.json', 'utf8')); } catch { return []; }
}
async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || '{}');
}

// ---- Tiny web server ----
function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://' + req.headers.host);
    try {
      if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE);

      if (url.pathname === '/login') {
        const verifier = b64url(crypto.randomBytes(48));
        const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
        pending = { verifier, state: b64url(crypto.randomBytes(16)) };
        const q = new URLSearchParams({
          client_id: CLIENT_ID,
          response_type: 'code',
          redirect_uri: REDIRECT_URI,
          scope: SCOPES,
          code_challenge_method: 'S256',
          code_challenge: challenge,
          state: pending.state,
        });
        res.writeHead(302, { Location: 'https://accounts.spotify.com/authorize?' + q });
        return res.end();
      }

      if (url.pathname === '/callback') {
        if (url.searchParams.get('error')) {
          return send(res, 400, 'text/plain', 'Spotify said: ' + url.searchParams.get('error'));
        }
        if (!pending || url.searchParams.get('state') !== pending.state) {
          return send(res, 400, 'text/plain', 'State mismatch. Start again at /login.');
        }
        await tokenRequest({
          grant_type: 'authorization_code',
          code: url.searchParams.get('code'),
          redirect_uri: REDIRECT_URI,
          code_verifier: pending.verifier,
        });
        pending = null;
        res.writeHead(302, { Location: '/' });
        return res.end();
      }

      if (url.pathname === '/api/status') return json(res, 200, { signedIn: !!auth });

      // The SDK needs a token in the host's browser. Host only, never players (N6).
      if (url.pathname === '/api/token') return json(res, 200, { token: await accessToken() });

      if (url.pathname === '/api/devices') {
        const d = await api('GET', '/me/player/devices');
        return json(res, 200, d.devices.map(({ id, name, type, is_active }) => ({ id, name, type, is_active })));
      }

      if (url.pathname === '/api/clip' && req.method === 'POST') {
        const { deviceId } = await readJson(req);
        if (!deviceId) return json(res, 400, { error: 'deviceId missing' });
        const result = await playClip(deviceId);
        console.log('clip', result);
        return json(res, 200, result);
      }

      // ---- Listening test (step 3, M4, M12) ----
      if (url.pathname === '/api/test/status') {
        const pl = loadPlaylist();
        return json(res, 200, { total: pl.length, next: testIndex, rated: loadRatings().length });
      }

      if (url.pathname === '/api/test/next' && req.method === 'POST') {
        const { deviceId } = await readJson(req);
        const pl = loadPlaylist();
        if (!pl.length) return json(res, 400, { error: 'No playlist.json in this folder. Run playlist-spike.js first.' });
        if (testIndex >= pl.length) return json(res, 400, { error: 'All songs played. Restart the script to go again.' });
        const index = testIndex;
        const song = pl[index];
        const timing = await playClip(deviceId, song.uri);
        testIndex++; // advance only after a successful clip, so a failed one can be retried
        // Spike only: the reveal comes after the clip, like the game's reveal.
        return json(res, 200, { index, total: pl.length, year: song.year, title: song.title, artist: song.artist, ...timing });
      }

      if (url.pathname === '/api/test/rate' && req.method === 'POST') {
        const { index, rating } = await readJson(req);
        const song = loadPlaylist()[index];
        if (!song) return json(res, 400, { error: 'Unknown song' });
        const ratings = loadRatings().filter((r) => r.index !== index);
        ratings.push({ index, rating, year: song.year, title: song.title, artist: song.artist, uri: song.uri });
        fs.writeFileSync('listening-test.json', JSON.stringify(ratings, null, 2));
        const counts = ratings.reduce((c, r) => ((c[r.rating] = (c[r.rating] || 0) + 1), c), {});
        console.log('rated', index + 1, rating, counts);
        return json(res, 200, { rated: ratings.length, counts });
      }

      send(res, 404, 'text/plain', 'Not found');
    } catch (e) {
      console.error(e.message);
      json(res, 500, { error: e.message });
    }
  })
  .listen(PORT, '0.0.0.0', () => {
    console.log(`Laptop: open http://127.0.0.1:${PORT}`);
    console.log(`Phone:  open http://<this laptop's Wi-Fi address>:${PORT}`);
  });

// ---- Host test page ----
const PAGE = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Playback spike</title>
<style>
  body{font:16px system-ui,sans-serif;background:#111;color:#eee;margin:0;padding:16px;max-width:560px}
  button{font:inherit;min-height:44px;padding:0 16px;margin:4px 0;border:0;border-radius:8px;background:#1db954;color:#000}
  button:disabled{opacity:.4}
  a{color:#1db954}
  pre{white-space:pre-wrap;background:#222;padding:8px;border-radius:8px}
  ul{padding-left:0;list-style:none}
</style></head><body>
<h1>Playback spike</h1>
<p id="auth">Checking sign-in...</p>

<h2>A. Laptop: play in this page</h2>
<p id="sdk">Waiting for sign-in.</p>
<button id="here" disabled>Play 10 s clip here</button>

<h2>B. Phone: play in the Spotify app</h2>
<p>Open the Spotify app on the phone and play anything for a second so it appears. Then:</p>
<button id="list">List devices</button>
<ul id="devices"></ul>

<h2>C. Listening test (step 3)</h2>
<p id="tstatus">Checking for playlist.json...</p>
<label for="dev">Play on: </label>
<select id="dev" style="font:inherit;min-height:44px;max-width:100%"></select>
<br><button id="next" disabled>Play next song</button>
<div id="reveal" hidden>
  <p id="song"></p>
  <button data-r="clear">Clear, recognisable intro</button>
  <button data-r="weak">Hard to recognise</button>
  <button data-r="bad">Silent or bad clip</button>
  <button data-r="wrong-year">Year looks wrong</button>
</div>

<h2>Result</h2>
<pre id="out">-</pre>

<script>
const $ = (id) => document.getElementById(id);
const out = (t) => { $('out').textContent = typeof t === 'string' ? t : JSON.stringify(t, null, 2); };
let player = null, sdkDevice = null;

fetch('/api/status').then((r) => r.json()).then((s) => {
  if (!s.signedIn) { $('auth').innerHTML = '<a href="/login">Connect Spotify Premium</a> (do this on the laptop)'; return; }
  $('auth').textContent = 'Signed in to Spotify.';
  if (window.isSecureContext) {
    $('sdk').textContent = 'Player loading...';
    const sc = document.createElement('script');
    sc.src = 'https://sdk.scdn.co/spotify-player.js';
    document.body.appendChild(sc);
  } else {
    $('sdk').textContent = 'The in-page player needs HTTPS or 127.0.0.1. Use route B on this device.';
  }
});

window.onSpotifyWebPlaybackSDKReady = () => {
  player = new Spotify.Player({
    name: 'Music Man spike',
    getOAuthToken: (cb) => fetch('/api/token').then((r) => r.json()).then((j) => cb(j.token)),
    volume: 0.8,
  });
  player.addListener('ready', ({ device_id }) => { sdkDevice = device_id; $('sdk').textContent = 'Player ready.'; $('here').disabled = false; addDevice(device_id, 'This page (laptop player)', true); });
  player.addListener('not_ready', () => { $('sdk').textContent = 'Player went offline.'; $('here').disabled = true; });
  ['initialization_error', 'authentication_error', 'account_error', 'playback_error'].forEach((ev) =>
    player.addListener(ev, ({ message }) => out(ev + ': ' + message)));
  player.addListener('autoplay_failed', () => out('Browser blocked autoplay. Tap the button again.'));
  player.connect();
};

async function clip(deviceId) {
  out('Playing... (about 11 seconds)');
  const r = await fetch('/api/clip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  out(await r.json());
}

// The tap unlocks browser audio (autoplay rules), then the server starts the clip.
$('here').onclick = async () => { await player.activateElement(); clip(sdkDevice); };

$('list').onclick = async () => {
  const list = await (await fetch('/api/devices')).json();
  if (!Array.isArray(list)) return out(list);
  $('devices').innerHTML = '';
  if (!list.length) { $('devices').textContent = 'No devices. Open the Spotify app and play something briefly.'; return; }
  list.forEach((d) => {
    addDevice(d.id, d.name + ' (' + d.type + ')');
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = 'Play clip on ' + d.name + ' (' + d.type + (d.is_active ? ', active' : '') + ')';
    b.onclick = () => clip(d.id);
    li.appendChild(b);
    $('devices').appendChild(li);
  });
};

// ---- Listening test ----
let lastIndex = null;
function addDevice(id, label, select) {
  if ([...$('dev').options].some((o) => o.value === id)) return;
  const o = new Option(label, id);
  $('dev').add(o);
  if (select) $('dev').value = id;
  $('next').disabled = !$('tstatus').dataset.ok;
}
async function testStatus() {
  const s = await (await fetch('/api/test/status')).json();
  if (!s.total) { $('tstatus').textContent = 'No playlist.json yet. Run playlist-spike.js in this folder, then reload.'; return; }
  $('tstatus').dataset.ok = '1';
  $('tstatus').textContent = 'Playlist: ' + s.total + ' songs. Next: song ' + (s.next + 1) + '. Rated so far: ' + s.rated + '. Pick a device (List devices adds phones).';
  $('next').disabled = !$('dev').value;
}
testStatus();
$('next').onclick = async () => {
  if ($('dev').value === sdkDevice && player) await player.activateElement();
  $('next').disabled = true;
  $('reveal').hidden = true;
  out('Playing... listen first, the answer shows after the clip.');
  const r = await (await fetch('/api/test/next', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: $('dev').value }),
  })).json();
  $('next').disabled = false;
  if (r.error) return out(r);
  lastIndex = r.index;
  $('song').textContent = 'Song ' + (r.index + 1) + ' of ' + r.total + ': ' + r.year + ', ' + r.artist + ' - ' + r.title;
  $('reveal').hidden = false;
  out({ startMs: r.startMs, clipMs: r.clipMs });
  testStatus();
};
$('reveal').onclick = async (e) => {
  const rating = e.target.dataset && e.target.dataset.r;
  if (!rating || lastIndex === null) return;
  const r = await (await fetch('/api/test/rate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ index: lastIndex, rating }),
  })).json();
  $('reveal').hidden = true;
  out({ saved: rating, totals: r.counts });
  testStatus();
};
</script>
</body></html>`;
