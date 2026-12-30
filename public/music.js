// music.js - the laptop's music screen (L1, L3, D2).
// Slice 1 shows the QR code, the join link and the live lobby.
// Spotify's browser player is added here in slice 2 (M13).

let shownLink = '';

function drawQr(link) {
  const box = document.getElementById('qr');
  if (typeof qrcode !== 'function') { box.innerHTML = '<p style="color:#0B0B14;text-align:center;margin:0">The QR code needs the laptop to be online. Use the link below.</p>'; return; }
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  box.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
}

document.getElementById('copy').onclick = async (e) => {
  try { await navigator.clipboard.writeText(shownLink); e.target.textContent = 'Copied'; }
  catch { e.target.textContent = 'Select the link and copy it'; }
  setTimeout(() => { e.target.textContent = 'Copy link'; }, 2000);
};

function render(v) {
  if (!v) return;
  Pip.setActive(v.status === 'playing' && !!v.round && v.round.phase === 'listening'); // D17
  spotifyPart(v);
  if (v.link !== shownLink) {
    shownLink = v.link;
    document.getElementById('link').textContent = v.link;
    drawQr(v.link);
  }
  const n = v.players.length;
  const host = v.players.find((p) => p.host);
  const heading = document.getElementById('heading');
  const status = document.getElementById('status');
  const panel = document.getElementById('roundPanel');
  const playing = v.status === 'playing' && v.round;
  document.querySelector('.screen').classList.toggle('playing', !!playing);
  panel.classList.toggle('hidden', !playing);
  if (playing) {
    syncClock(v.round.serverNow);
    panel.innerHTML = roundHtml(v.round, { laptop: true });
    const bar = panel.querySelector('.topbar');
    if (bar) bar.style.width = '100%';
    tickRings();
    return;
  }
  if (!host) {
    heading.textContent = n ? `${n} joined` : 'Waiting for players';
    status.textContent = n ? "Waiting for someone to tap I'll host" : 'Scan the QR code to join';
  } else {
    heading.textContent = `${n} in the lobby`;
    status.textContent = v.spotifyConnected
      ? 'Spotify connected · music plays here'
      : v.signedIn
        ? `${host.emoji} ${host.name} has signed in to Spotify. Click the button below to turn on the sound.`
        : `Waiting for ${host.emoji} ${host.name} to connect Spotify on their phone`;
  }
  document.getElementById('players').innerHTML = v.players.map((p) => `
    <li class="${isNew(p.id) ? 'new' : ''}"><span class="name">${esc(p.emoji)} ${esc(p.name)}</span>
    ${p.host ? '<span class="tag">Host</span>' : p.ready ? '<span class="ready">Ready</span>' : '<span class="waiting">Not ready</span>'}</li>`).join('');
}

// ---- Spotify's browser player (M13) ----
// Loads once the host has signed in on their phone. Browsers only allow sound after
// a click on the page, so the laptop shows one button to turn the sound on.
let player = null;
let myDevice = null;

function loadPlayer() {
  if (player || window.Spotify) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    player = new Spotify.Player({
      name: 'I Am the Music Man',
      volume: 0.9,
      getOAuthToken: (cb) => fetch('/api/screen/token', { method: 'POST' }).then((r) => r.json()).then((j) => j.ok && cb(j.token)),
    });
    player.addListener('ready', ({ device_id }) => { myDevice = device_id; render(lastView); });
    player.addListener('not_ready', () => { myDevice = null; render(lastView); });
    player.addListener('autoplay_failed', () => { myDevice = null; render(lastView); });
    ['initialization_error', 'authentication_error', 'account_error', 'playback_error'].forEach((ev) =>
      player.addListener(ev, ({ message }) => console.error(ev, message)));
    player.connect();
  };
  const sc = document.createElement('script');
  sc.src = 'https://sdk.scdn.co/spotify-player.js';
  document.head.appendChild(sc);
}

document.getElementById('sound').onclick = async () => {
  if (!player || !myDevice) return;
  await player.activateElement();
  await fetch('/api/screen/device', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: myDevice }),
  });
};

// Sound check from the laptop: replay as often as needed while a speaker is set up. Proposed.
document.getElementById('testsound').onclick = () => fetch('/api/screen/test', { method: 'POST' });

let lastView = null;
function spotifyPart(v) {
  const btn = document.getElementById('sound');
  if (v.signedIn) loadPlayer();
  const needClick = v.signedIn && v.status !== 'playing' && (!v.spotifyConnected || v.deviceId !== myDevice);
  btn.classList.toggle('hidden', !needClick);
  btn.disabled = !myDevice;
  btn.textContent = myDevice ? 'Click here to turn on the sound' : 'Starting the Spotify player...';
  const test = document.getElementById('testsound');
  test.classList.toggle('hidden', !(v.spotifyConnected && !needClick && v.status !== 'playing'));
  test.textContent = v.testing ? 'Playing... click to start it again' : 'Play a test clip';
}

live('screen=1', (m) => { if (m.type === 'screen') { lastView = m.view; render(m.view); } });
