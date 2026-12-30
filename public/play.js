// play.js - the player's page, on a phone, laptop or tablet (L2 to L15).
// Slice 1: join, Who's hosting?, lobby with Ready, the host's checklist and Start.

const code = location.pathname.split('/')[2] || '';
const app = document.getElementById('app');
const KEY = 'mm-token-' + code;
let token = store.get(KEY);
let view = null;
let busy = false;

const header = '<h1 class="title"><span>I Am the Music Man</span></h1>';

function show(html) { app.innerHTML = header + html; }

// ---- Join (L2) ----
function joinScreen(error) {
  show(`
    <p class="muted" style="margin:0">Enter a name the others will recognise.</p>
    <form id="join" class="bottom" autocomplete="off">
      <label for="name" class="muted">Your name</label>
      <input type="text" id="name" maxlength="16" required autofocus enterkeyhint="go">
      <p class="error" id="err">${esc(error || '')}</p>
      <button class="btn" type="submit">Join</button>
    </form>`);
  document.getElementById('join').onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    if (!name) return;
    const r = await api('join', { code, name });
    if (!r.ok) return joinScreen(message(r.reason));
    token = r.token;
    store.set(KEY, token);
    connect();
  };
}

function message(reason) {
  return {
    no_game: 'This game has ended. Scan the QR code on the laptop again.',
    lobby_full: 'This game is full (15 players).',
    game_in_progress: 'Game in progress. Wait for the next one.',
    name_required: 'Enter a name.',
    slow_down: 'Too many tries. Wait a minute.',
    host_taken: 'Someone else is already hosting.',
    network: 'Cannot reach the game. Check you are on the home Wi-Fi.',
  }[reason] || 'Something went wrong. Try again.';
}

function endScreen(text) {
  if (link) { link.stop(); link = null; }
  store.del(KEY);
  token = null;
  show(`<div class="card"><p style="margin:0">${esc(text)}</p></div>`);
}

// ---- Live view (X5) ----
let link = null;
function connect() {
  if (link) return;
  link = live('token=' + encodeURIComponent(token), (m) => {
    if (m.type === 'view') { view = m.view; render(); }
    if (m.type === 'removed') endScreen('The host removed you from this game.');
    if (m.type === 'left') endScreen('You left the game.');
    if (m.type === 'ended') endScreen('This game has ended. Scan the QR code on the laptop to join the new one.');
  });
}

async function act(name, body) {
  if (busy) return;
  busy = true;
  const r = await api(name, body, token);
  busy = false;
  const err = document.getElementById('err');
  if (!r.ok && err) err.textContent = message(r.reason);
}

function playerList(v, { removable }) {
  return `<ul class="players">${v.players.map((p) => `
    <li class="${p.id === v.you ? 'you ' : ''}${isNew(p.id) ? 'new' : ''}">
      <span class="name">${esc(p.emoji)} ${esc(p.name)}${p.id === v.you ? ' (you)' : ''}</span>
      <span style="display:flex;gap:8px;align-items:center">
        ${p.host ? '<span class="tag">Host</span>' : ''}
        ${p.host ? '' : p.ready ? '<span class="ready">Ready</span>' : v.status === 'lobby' ? '<span class="waiting">Not ready</span>' : ''}
        ${removable && !p.host ? `<button class="small" data-remove="${esc(p.id)}" type="button">Remove</button>` : ''}
      </span>
    </li>`).join('')}</ul>`;
}

function render() {
  const v = view;
  if (!v) return;
  Pip.setActive(v.status === 'playing' && !!v.round && v.round.phase === 'listening'); // D17
  const me = v.players.find((p) => p.id === v.you);
  if (!me) return endScreen('You are no longer in this game.');
  const host = v.players.find((p) => p.host);

  // L10: Who's hosting?
  if (v.status === 'waiting_for_host') {
    show(`
      <h2 class="display" style="font-size:24px">Who's hosting?</h2>
      <p class="muted" style="margin:0">The host plays too, and needs Spotify Premium on their phone. The music plays from the laptop.</p>
      ${playerList(v, { removable: false })}
      <div class="bottom">
        <p class="error" id="err"></p>
        <button class="btn pink" id="host" type="button">I'll host</button>
        <p class="status" style="margin:0">Or wait for someone else to tap it.</p>
      </div>`);
    document.getElementById('host').onclick = () => act('host');
    return;
  }

  if (v.status === 'playing' && v.round) {
    syncClock(v.round.serverNow);
    const rd = v.round;
    // T5: show my own placement at once, before the server confirms it.
    if (rd.phase === 'place' && localGap && localGap.key === roundKey(rd)) rd.myGap = localGap.gap;
    if (rd.phase !== 'place') localGap = null;
    Pip.timeline(rd.phase === 'place' && rd.canPlace && !rd.myLocked && !(rd.tiebreak && rd.tiebreak.out), roundKey(rd), rd.endsAt, rd.total); // D15
    if (dragging && rd.phase !== 'place') dragging.cancel();
    app.innerHTML = roundHtml(rd, { youId: v.you, isHost: v.isHost });
    tickRings();
    const g = document.getElementById('gotit');
    if (g) g.onclick = () => act('gotIt');
    const go = document.getElementById('rulesdone');
    if (go) go.onclick = () => act('rulesDone');
    app.querySelectorAll('[data-choice]').forEach((el) => { el.onclick = () => act('answer', { choice: el.dataset.choice }); });
    const n = document.getElementById('next');
    if (n) n.onclick = () => act('next');
    app.querySelectorAll('.timeline [data-gap]').forEach((el) => {
      el.onclick = () => placeAt(Number(el.dataset.gap));
      if (el.classList.contains('song-tile') && !el.disabled) el.onpointerdown = (e) => startDrag(e, 'Song', el);
    });
    const chip = document.getElementById('chip');
    if (chip) chip.onpointerdown = (e) => startDrag(e, 'Song');
    const lk = document.getElementById('lockin');
    if (lk) lk.onclick = () => act('lock');
    const pa = document.getElementById('playagain');
    if (pa) pa.onclick = () => act('playAgain');
    return;
  }

  // Lobby, host view (L5, L8, M1, M8)
  if (v.isHost) {
    const b = v.startBlockers;
    const item = (done, text) => `<li class="${done ? 'done' : ''}"><span class="dot">${done ? '&#10003;' : ''}</span>${esc(text)}</li>`;
    const readyCount = v.players.filter((p) => p.ready).length;
    show(`
      <span class="tag">Hosting</span>
      <div class="card">
        <ul class="check">
          ${item(v.spotifyConnected, v.spotifyConnected ? 'Spotify connected · music plays on the laptop' : 'Connect Spotify')}
          ${item(!b.includes('not_enough_ready'), v.spotifyConnected
            ? `${readyCount} of at least 2 players ready (you included)`
            : `${readyCount} of at least 2 ready · you count once Spotify is connected`)}
          ${item(v.gamePrepared, v.gamePrepared ? 'Game prepared' : v.songProblem ? 'Song finder stopped. Check the keys on the laptop.' : 'Preparing the game')}
        </ul>
      </div>
      ${spotifyPart(v)}
      ${playerList(v, { removable: true })}
      <div class="bottom">
        <p class="error" id="err"></p>
        <button class="btn" id="start" type="button" ${b.length ? 'disabled' : ''}>Start game</button>
        <button class="btn ghost" id="leave" type="button">Stop hosting and leave</button>
      </div>`);
    const sp = document.getElementById('spotify');
    if (sp) sp.onclick = () => act('devSpotify');
    const tc = document.getElementById('testclip');
    if (tc) tc.onclick = () => act('testClip');
    document.getElementById('start').onclick = () => act('start');
    document.getElementById('leave').onclick = () => act('leave');
    app.querySelectorAll('[data-remove]').forEach((el) => { el.onclick = () => act('remove', { target: el.dataset.remove }); });
    return;
  }

  // Lobby, player view (L4)
  const waitText = v.spotifyConnected
    ? `Waiting for ${host.emoji} ${host.name} to start`
    : `Waiting for ${host.emoji} ${host.name} to connect Spotify`;
  show(`
    <p class="muted" style="margin:0">You are <b style="color:var(--text)">${esc(me.emoji)} ${esc(me.name)}</b></p>
    ${playerList(v, { removable: false })}
    <p class="muted" style="margin:0;font-size:14px">Tip: keep your screen on during the game.</p>
    <div class="bottom">
      <p class="status" style="margin:0">${esc(waitText)}</p>
      <p class="error" id="err"></p>
      <button class="btn ${me.ready ? 'on' : ''}" id="ready" type="button" aria-pressed="${me.ready}">${me.ready ? 'Ready · tap to undo' : 'Ready'}</button>
      <button class="btn ghost" id="leave" type="button">Leave</button>
    </div>`);
  document.getElementById('ready').onclick = () => act('ready', { ready: !me.ready });
  document.getElementById('leave').onclick = () => act('leave');
}

// ---- Timeline placement (T3 to T5) ----
let localGap = null;
const roundKey = (r) => `${r.number}-${r.tiebreak ? r.tiebreak.round : 0}`;

async function placeAt(gap) {
  const rd = view && view.round;
  if (!rd || rd.phase !== 'place' || !rd.canPlace || rd.myLocked) return;
  const first = rd.myGap === null || rd.myGap === undefined;
  localGap = { key: roundKey(rd), gap };
  justDropped = gap; // D4: pop once in the new gap
  render();
  justDropped = null;
  if (first) Pip.react(); // D15: Pip may comment once when the song is first placed
  const r = await api('place', { gap }, token);
  if (!r.ok && localGap && localGap.gap === gap) { localGap = null; render(); }
}

// D6 (Proposed): a gentle pulsing buzz while dragging. Not every browser supports it (not iOS Safari).
let buzzTimer = null;
function buzz(on) {
  if (!navigator.vibrate) return;
  clearInterval(buzzTimer);
  if (!on) { navigator.vibrate(0); return; }
  const pulse = () => navigator.vibrate([25, 60, 25, 60, 25, 60, 25, 60, 25, 60]);
  pulse();
  buzzTimer = setInterval(pulse, 420);
}

// T4: drag by touch or mouse. A ghost follows the finger; the gap under it lights up.
let dragging = null;
function startDrag(e, label, from) {
  if (dragging) return;
  e.preventDefault();
  if (from) from.closest('li').classList.add('lifting'); // the song leaves its place, so that space closes
  const ghost = document.createElement('div');
  ghost.className = 'song-chip song-ghost';
  ghost.textContent = label;
  document.body.appendChild(ghost);
  let x = e.clientX, y = e.clientY, over = null, moved = false, raf = 0;
  const sx = x, sy = y;
  // T3: the space between two years nearest the finger opens up to make room for the song.
  const slotAt = () => {
    const list = document.querySelector('.timeline.mine');
    if (!list) return null;
    const box = list.getBoundingClientRect();
    if (x < box.left - 40 || x > box.right + 40 || y < box.top - 80 || y > box.bottom + 80) return null;
    let best = null, bestD = Infinity;
    document.querySelectorAll('.timeline.mine .slot').forEach((li) => {
      const b = li.getBoundingClientRect();
      const d = Math.abs(y - (b.top + b.height / 2));
      if (d < bestD) { best = li; bestD = d; }
    });
    const cur = document.querySelector('.timeline.mine .slot.open');
    if (cur && best !== cur) {
      const b = cur.getBoundingClientRect();
      if (Math.abs(y - (b.top + b.height / 2)) < bestD + 24) return cur; // a little stickiness, so it does not flicker
    }
    return best;
  };
  const paint = () => {
    ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(1.06)`;
    const z = slotAt();
    document.querySelectorAll('.slot.open').forEach((el) => { if (el !== z) el.classList.remove('open'); });
    if (z) z.classList.add('open');
    over = z ? Number(z.querySelector('[data-gap]').dataset.gap) : null;
  };
  const scroll = () => { // keep the whole timeline reachable while dragging
    const edge = 110;
    if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 6));
    else if (y > innerHeight - edge) window.scrollBy(0, Math.ceil((y - innerHeight + edge) / 6));
    paint();
    raf = requestAnimationFrame(scroll);
  };
  const onMove = (ev) => { x = ev.clientX; y = ev.clientY; if (Math.hypot(x - sx, y - sy) > 6) moved = true; };
  const end = (drop) => {
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    ghost.remove();
    buzz(false);
    document.querySelectorAll('.slot.open').forEach((el) => el.classList.remove('open'));
    document.querySelectorAll('.lifting').forEach((el) => el.classList.remove('lifting'));
    dragging = null;
    if (drop && moved && over !== null) placeAt(over);
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  dragging = { cancel: () => end(false) };
  buzz(true); // D6 (Proposed): the phone buzzes gently until the song is let go
  paint();
  raf = requestAnimationFrame(scroll);
}

// M1: the host's Spotify steps, on their own phone.
function spotifyPart(v) {
  const problem = {
    premium_required: 'That Spotify account is not Premium. Sign in with a Premium account, or let someone else host.',
    declined: 'Spotify sign-in was cancelled. Try again.',
    sign_in_failed: 'Spotify sign-in did not finish. Try again.',
    playback_failed: 'The test clip did not play. Check the laptop is online and its sound is on.',
  }[v.spotifyError];
  const who = v.spotifyWho ? ` Spotify signed in as "${v.spotifyWho.name}" (plan: ${v.spotifyWho.plan}).` : '';
  const err = problem ? `<p class="error" style="margin:0">${esc(problem + who)}</p>` : '';
  if (!v.spotifyAvailable) {
    return v.spotifyConnected ? '' : v.dev
      ? '<button class="btn spotify" id="spotify" type="button">Connect Spotify (test mode)</button>'
      : '<p class="muted" style="margin:0">Spotify is not set up on the laptop yet.</p>';
  }
  if (v.spotifyConnected) {
    // Sound check: play it as often as needed, for example while pairing a speaker. Tap again to restart.
    return err + `<button class="btn ghost" id="testclip" type="button">${v.testing ? 'Playing... tap to start it again' : 'Play a test clip on the laptop'}</button>
      <p class="muted" style="margin:0;font-size:14px">Setting up a speaker? Play the test clip as often as you need.</p>`;
  }
  if (v.signedIn) {
    return err + '<div class="card"><p style="margin:0">Signed in. Now click <b>Turn on the sound</b> on the laptop screen.</p></div>';
  }
  return err + `
    <a class="btn spotify" style="display:flex;align-items:center;justify-content:center;text-decoration:none;color:#0B0B14" href="/spotify/login?t=${encodeURIComponent(token)}">Connect Spotify</a>
    <p class="muted" style="margin:0;font-size:14px">Sign in with the Spotify Premium account on this phone. The music plays from the laptop.</p>`;
}

// L7: come back as the same player with the stored token, or join fresh.
(async function startUp() {
  if (token) {
    const r = await api('join', { code, token });
    if (r.ok && r.token === token) return connect();
    store.del(KEY);
    token = null;
    if (r.reason === 'no_game') return endScreen(message('no_game'));
  }
  joinScreen();
})();
