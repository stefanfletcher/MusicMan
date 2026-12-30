// index.js - the game server (X2). Runs on the host's laptop at home (X6).
//
// Build slice 1: QR join, Who's hosting?, Ready and Start over home Wi-Fi.
// Spotify sign-in and the song builder arrive in slices 2 and 3. Until then,
// run with DEV=1: the host gets a test "Connect Spotify" button and the game
// counts as prepared after a few seconds.
//
//   Windows:  $env:DEV="1"; node server/index.js
//   Then open http://127.0.0.1:8888 on the laptop.
//
// The music screen is served only to the laptop itself (127.0.0.1). Players
// reach the game through the join link on the home Wi-Fi address.

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const L = require('./lobby');
const { accept } = require('./ws');
const { createSpotify, TEST_TRACK } = require('./spotify');
const { createBuilder, realSources, randomYear } = require('./playlist');
const R = require('./round');

const DEV = process.env.DEV === '1';
// M1: the GitHub Pages bounce page, added to the Spotify app's Redirect URIs.
const SPOTIFY_REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || 'https://stefanfletcher.github.io/MusicMan/';
const FAKE_SONGS_MS = Number(process.env.FAKE_SONGS_MS || 4000);
const PUBLIC = path.join(__dirname, '..', 'public');
const STATIC = {
  'style.css': 'text/css; charset=utf-8',
  'common.js': 'text/javascript; charset=utf-8',
  'play.js': 'text/javascript; charset=utf-8',
  'music.js': 'text/javascript; charset=utf-8',
  'round.js': 'text/javascript; charset=utf-8',
  'pip.js': 'text/javascript; charset=utf-8',
};

// The laptop's address on the home Wi-Fi. Windows can list virtual adapters
// too, so home ranges are preferred and HOST_IP can override.
function lanAddress() {
  if (process.env.HOST_IP) return process.env.HOST_IP;
  const all = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  return all.find((a) => a.startsWith('192.168.')) ||
    all.find((a) => a.startsWith('10.')) ||
    all.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a)) ||
    '127.0.0.1';
}

function isLaptop(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
}

// M8: real songs need all three keys. Typed into PowerShell, never saved to a file.
function songSourcesFromEnv() {
  const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, ANTHROPIC_API_KEY } = process.env;
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !ANTHROPIC_API_KEY) return null;
  return realSources({
    clientId: SPOTIFY_CLIENT_ID, clientSecret: SPOTIFY_CLIENT_SECRET, apiKey: ANTHROPIC_API_KEY,
    model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5', // Proposed default, from the step 3 spike
  });
}

function createServer({ port = 8888, spotifyClientId = process.env.SPOTIFY_CLIENT_ID, songSources = songSourcesFromEnv(), times = {}, target = R.TARGET, testSong = null, online = process.env.ONLINE === '1', publicUrl = process.env.PUBLIC_URL, hostPin = process.env.HOST_PIN } = {}) {
  // O1, O2: online mode refuses to start without a secure public address and a strong host PIN.
  if (online) {
    if (!/^https:\/\/[^/\s]+$/.test(String(publicUrl || '').replace(/\/+$/, '')) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(publicUrl || '').replace(/\/+$/, ''))) throw new Error('Online mode needs PUBLIC_URL, for example https://music-man.example.com');
    if (String(hostPin || '').length < 8) throw new Error('Online mode needs HOST_PIN of at least 8 characters');
    publicUrl = String(publicUrl).replace(/\/+$/, '');
  }
  const T = { ...R.TIMES, ...times }; // tests can shorten the timers
  const TARGET = target;
  const spotify = spotifyClientId ? createSpotify({ clientId: spotifyClientId, redirectUri: online ? `${publicUrl}/spotify/callback` : SPOTIFY_REDIRECT_URI }) : null;
  let game = null;          // N3: one game at a time
  const screens = new Set(); // music screens open on the laptop
  const joinsByIp = new Map(); // N7: simple join rate limit

  function newGame() {
    if (game) {
      clearTimeout(game.fakeTimer);
      if (game.round) clearTimeout(game.round.timer);
      if (game.builder) game.builder.stop();
      for (const set of game.sockets.values()) for (const c of set) c.send({ type: 'ended' });
    }
    // L1, N7: an unguessable code that only ever lives inside the link.
    const code = crypto.randomBytes(12).toString('base64url');
    if (spotify) spotify.signOut();
    const g = { lobby: L.createLobby(code), tokens: new Map(), sockets: new Map(), fakeTimer: null, builder: null, songProblem: null, spotifyError: null, testing: false };
    game = g;
    if (songSources) {
      // M8: building starts as soon as the game exists and never shows a count.
      g.builder = createBuilder({
        sources: songSources,
        onChange: () => { g.lobby.songsReady = g.builder.unplayed(); if (game === g) broadcast(); },
        onFatal: (e) => { g.songProblem = e.message; console.error('Song builder stopped: ' + e.message); if (game === g) broadcast(); },
      });
      g.builder.start();
    } else if (DEV) {
      // Stand-in for the song builder (M8) until slice 3.
      game.fakeTimer = setTimeout(() => { game.lobby.songsReady = L.MIN_SONGS; broadcast(); }, FAKE_SONGS_MS);
    }
    broadcast();
    return game;
  }

  function joinLink() {
    if (online) return `${publicUrl}/j/${game.lobby.code}`; // O3
    return `http://${lanAddress()}:${server.address().port}/j/${game.lobby.code}`;
  }

  function screenView() {
    const v = L.viewFor(game.lobby, null);
    delete v.code;
    delete v.you;
    delete v.isHost;
    return { ...v, round: roundView(game, null), link: joinLink(), signedIn: !!(spotify && spotify.signedIn()), deviceId: game.lobby.spotify.deviceId, testing: game.testing };
  }

  function playTestClip() {
    if (game.lobby.status === 'playing') return { ok: false, reason: 'game_in_progress' };
    if (!spotify || !game.lobby.spotify.connected) return { ok: false, reason: 'not_connected' };
    const g = game;
    const run = (g.testRun || 0) + 1;
    g.testRun = run;
    g.testing = true;
    g.spotifyError = null;
    broadcast();
    spotify.playClip(g.lobby.spotify.deviceId, TEST_TRACK)
      .then((t) => { if (!t.replaced) console.log(`Test clip started in ${t.startMs} ms`); })
      .catch((e) => { if (g.testRun === run) g.spotifyError = 'playback_failed'; console.error(e.message); })
      .finally(() => { if (game === g && g.testRun === run) { g.testing = false; broadcast(); } });
    return { ok: true };
  }

  // N2: each device gets only its own view.
  function broadcast() {
    if (!game) return;
    for (const [id, set] of game.sockets) {
      const view = playerView(id);
      for (const c of set) c.send({ type: 'view', view });
    }
    for (const c of screens) c.send({ type: 'screen', view: screenView() });
  }

  // N2: a player's own view, plus the host's Spotify progress (M1). No tokens, no song data.
  function playerView(id) {
    const view = { ...L.viewFor(game.lobby, id), dev: DEV, spotifyAvailable: !!spotify, round: roundView(game, id) };
    if (view.isHost) {
      view.signedIn = !!(spotify && spotify.signedIn());
      view.spotifyError = game.spotifyError;
      view.spotifyWho = game.spotifyError === 'premium_required' && spotify ? spotify.who() : null; // host only: name and plan
      view.testing = game.testing;
      view.songProblem = !!game.songProblem;
      view.songsAvailable = !!songSources;
    }
    return view;
  }

  function playerFor(req) {
    const id = game && game.tokens.get(String(req.headers['x-token'] || ''));
    return id && game.lobby.players.some((p) => p.id === id) ? id : null;
  }

  // ---- Rounds (R1 to R9, T1 to T8, S1 to S9), driven by server timers (N1, D14) ----
  function phase(g, name, ms, then) {
    clearTimeout(g.round.timer);
    g.round.phase = name;
    g.round.total = ms ? ms / 1000 : null;
    g.round.endsAt = ms ? Date.now() + ms : null;
    if (ms && then) g.round.timer = setTimeout(() => { if (game === g) then(g); }, ms);
    broadcast();
  }

  function startGame(g) {
    g.scores = {};
    for (const p of g.lobby.players) g.scores[p.id] = { streak: 0, correct: 0 };
    g.tb = null;      // S5: tiebreaker state, while one runs
    g.winners = null; // S8: who won
    g.timelines = {}; // T1: each player's own timeline (server and that player only)
    g.round = { number: 0, gotIt: new Set(), answers: {}, results: {}, tiles: [], placements: {}, locked: new Set(), timer: null, failures: 0 };
    phase(g, 'rules', null); // R1: no timer, so everyone can read the rules at their own pace
  }

  function takeSong(g) {
    if (testSong) return testSong(); // tests only: a known song year
    if (g.builder) return g.builder.take();
    return DEV ? { uri: 'dev', year: randomYear(), title: 'Test song', artist: 'Test mode' } : null; // test mode: no music, a random year
  }

  function startRound(g) {
    const song = takeSong(g);
    if (!song) { // edge case: "Finding the next song"
      phase(g, 'finding', null);
      g.round.timer = setTimeout(() => { if (game === g) startRound(g); }, 1000);
      return;
    }
    const rd = g.round;
    if (!g.tb) rd.number += 1; // tiebreaker songs do not count as rounds
    rd.song = song;          // server only (N2)
    rd.answers = {};
    rd.results = {};
    rd.placements = {};
    rd.locked = new Set();
    rd.prompt = null;
    rd.newTile = null;
    phase(g, 'listening', null); // the ring starts once Spotify confirms the audio began (R2, D14)
    const device = g.lobby.spotify.deviceId;
    if (!spotify || !device || song.uri === 'dev' || device.startsWith('dev')) {
      rd.endsAt = Date.now() + T.listening;
      rd.total = T.listening / 1000;
      broadcast();
      rd.timer = setTimeout(() => { if (game === g) afterListening(g); }, T.listening);
      return;
    }
    spotify.playClip(device, song.uri, (startedAt) => {
      if (game !== g) return;
      rd.endsAt = startedAt + T.listening;
      rd.total = T.listening / 1000;
      broadcast();
    }).then(() => {
      rd.failures = 0;
      if (game === g) afterListening(g);
    }).catch((e) => {
      // M6: a track that fails twice is skipped with no effect on streaks.
      console.error('Clip did not play: ' + e.message);
      if (game !== g) return;
      if (!g.tb) rd.number -= 1;
      rd.failures += 1;
      if (rd.failures >= 2) { rd.failures = 0; return startRound(g); }
      if (g.builder) g.builder.putBack(song);
      setTimeout(() => { if (game === g) startRound(g); }, 1000);
    });
  }

  // R9: round 1 is Before or After; from round 2, and in tiebreakers, players place the song (T3, S5).
  function afterListening(g) {
    const rd = g.round;
    if (!g.tb && rd.number === 1) {
      rd.prompt = R.promptYear(rd.song.year); // R4, R5
      return phase(g, 'answer', T.answer, resolveRound); // R7
    }
    phase(g, 'place', T.place, resolvePlace); // T6
  }

  function connectedIds(g) {
    return g.lobby.players.filter((p) => (g.sockets.get(p.id) || new Set()).size > 0).map((p) => p.id);
  }

  // Who may place this round: everyone, or only the tied players still in a tiebreaker (S5).
  function canPlace(g, id) {
    if (!g.tb) return g.lobby.players.some((p) => p.id === id);
    return g.tb.players.includes(id) && !g.tb.out.has(id);
  }

  // T1, T3: the timeline a player places on: their own, or the tiebreaker's (S5).
  function liveTiles(g, id) { return g.tb ? g.tb.tiles : (g.timelines[id] || g.round.tiles); }

  function score(g, id, right) {
    g.round.results[id] = right;
    g.scores[id] = R.applyResult(g.scores[id] || { streak: 0, correct: 0 }, right); // S1
  }

  function resolveRound(g) {
    const rd = g.round;
    if (rd.phase !== 'answer') return;
    for (const p of g.lobby.players) score(g, p.id, R.stage1Correct(rd.answers[p.id], rd.song.year, rd.prompt)); // R8
    rd.tiles = R.addTile([rd.prompt], rd.song.year); // R9: the full timeline of every year played
    // T1: everyone's timeline starts from round 1's shown year. A right answer in round 1 adds that song's year.
    for (const p of g.lobby.players) g.timelines[p.id] = rd.results[p.id] ? rd.tiles.slice() : [rd.prompt];
    rd.newTile = rd.song.year;
    phase(g, 'reveal', T.reveal, afterReveal); // S6
  }

  // T6, T7: a placed block locks by itself at time up; no block counts as wrong. S2: all resolved together.
  function resolvePlace(g) {
    const rd = g.round;
    if (rd.phase !== 'place') return;
    if (g.tb) return resolveTiebreak(g, true);
    for (const p of g.lobby.players) {
      const pl = rd.placements[p.id];
      const mine = g.timelines[p.id] || rd.tiles;
      const right = R.placementCorrect(mine, pl && pl.gap, rd.song.year); // T7: against your own timeline
      score(g, p.id, right);
      if (right) g.timelines[p.id] = R.addTile(mine, rd.song.year); // T8: only a right placement stays
    }
    rd.tiles = R.addTile(rd.tiles, rd.song.year); // the full correct timeline, shown at the reveal and on the leader screen
    rd.newTile = rd.song.year;
    phase(g, 'reveal', T.reveal, afterReveal);
  }

  // S5: the first tied player to lock in a right placement wins; a wrong one is out.
  // At time up, placed blocks lock by themselves; if several are right, the earliest placement wins (Proposed).
  function resolveTiebreak(g, timeUp) {
    const rd = g.round;
    const tb = g.tb;
    let winner = null;
    if (timeUp) {
      const right = tb.players
        .filter((id) => !tb.out.has(id) && rd.placements[id] && R.placementCorrect(tb.tiles, rd.placements[id].gap, rd.song.year))
        .sort((a, b) => rd.placements[a].at - rd.placements[b].at);
      winner = right[0] || null;
    } else {
      winner = tb.players.find((id) => rd.locked.has(id) && !tb.out.has(id) && R.placementCorrect(tb.tiles, rd.placements[id].gap, rd.song.year)) || null;
    }
    tb.winner = winner;
    for (const id of tb.players) rd.results[id] = id === winner;
    rd.newTile = rd.song.year;
    phase(g, 'reveal', T.reveal, afterReveal);
  }

  // After the reveal: a winner, a tiebreaker, or the leader screen and the next song (S4, S5, S9).
  function afterReveal(g) {
    if (g.tb) {
      if (g.tb.winner) return endGame(g, [g.tb.winner]);
      return startTiebreak(g, g.tb.players); // S5: nobody got it, so a new tiebreaker round
    }
    const won = R.winners(g.lobby.players, g.scores, TARGET);
    if (won.length === 1) return endGame(g, [won[0].id]);
    if (won.length > 1) return startTiebreak(g, won.map((p) => p.id));
    phase(g, 'leader', T.leader, startRound); // S9
  }

  function startTiebreak(g, ids) {
    g.tb = { players: ids, out: new Set(), tiles: R.tiebreakTiles(), winner: null, round: g.tb ? g.tb.round + 1 : 1 };
    startRound(g);
  }

  // S8: every device stops at once and shows the winner. The leader screen is skipped.
  function endGame(g, ids) {
    g.winners = ids;
    g.tb = null;
    phase(g, 'win', null);
  }

  const who = (g, id) => { const p = g.lobby.players.find((x) => x.id === id); return p ? { name: p.name, emoji: p.emoji } : { name: 'A player', emoji: '' }; };

  function board(g) {
    const rd = g.round;
    return g.lobby.players
      .map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, right: !!rd.results[p.id], ...g.scores[p.id] }))
      .sort((a, b) => b.streak - a.streak || b.correct - a.correct);
  }

  // What one device may see of the round. The song's year only from the reveal on (N2, S3).
  // Nobody is ever sent another player's answer or placement, the host included (S3).
  function roundView(g, id) {
    const rd = g.round;
    if (!rd) return null;
    const v = { phase: rd.phase, number: rd.number, endsAt: rd.endsAt, total: rd.total, serverNow: Date.now(), target: TARGET };
    if (g.tb) {
      v.tiebreak = { players: g.tb.players.map((p) => who(g, p)), round: g.tb.round, inIt: !!id && g.tb.players.includes(id), out: !!id && g.tb.out.has(id) };
    }
    if (id && g.scores[id]) v.me = g.scores[id];
    if (rd.phase === 'rules') {
      v.gotIt = id ? rd.gotIt.has(id) : undefined;
      v.gotItCount = g.lobby.players.filter((p) => rd.gotIt.has(p.id)).length;
      v.players = g.lobby.players.length;
    }
    if (rd.phase === 'answer') {
      v.prompt = rd.prompt;
      v.answered = Object.keys(rd.answers).length;
      v.players = g.lobby.players.length;
      if (id) v.myAnswer = rd.answers[id] || null;
    }
    if (rd.phase === 'place') {
      // T2: the laptop shows every year played so far as one timeline; phones get their own.
      v.tiles = id || g.tb ? liveTiles(g, id) : rd.tiles; // this player's own timeline: years already revealed (T1, N2)
      v.locked = rd.locked.size;
      v.players = g.tb ? g.tb.players.length : g.lobby.players.length;
      if (id) {
        v.canPlace = canPlace(g, id);
        v.myGap = rd.placements[id] ? rd.placements[id].gap : null;
        v.myLocked = rd.locked.has(id);
      }
    }
    if (rd.phase === 'reveal' || rd.phase === 'leader') {
      v.stage = g.tb ? 'tiebreak' : rd.prompt ? 1 : 2;
      v.prompt = rd.prompt;
      v.songYear = rd.song.year;
      // S3, R3: title and artist only from the reveal. The URI never leaves the server (L13).
      v.songTitle = rd.song.title || '';
      v.songArtist = rd.song.artist || '';
      v.tiles = g.tb ? R.addTile(g.tb.tiles, rd.song.year) : rd.tiles; // the full correct timeline
      if (id && g.timelines[id] && !g.tb) v.myTiles = g.timelines[id]; // only ever to its owner
      v.newTile = rd.newTile;
      if (id) { v.myAnswer = rd.answers[id] || null; v.myRight = !!rd.results[id]; v.placed = !!rd.placements[id]; }
      if (g.tb) v.tiebreak.winner = g.tb.winner ? who(g, g.tb.winner) : null;
      v.board = board(g); // S3: right or wrong, streak and tiles. Never anyone's answer.
      const top = R.leaders(g.lobby.players, g.scores);
      v.leaders = top.players.map((p) => ({ name: p.name, emoji: p.emoji }));
      v.leadStreak = top.streak;
      v.leadTiles = top.tiles;
    }
    if (rd.phase === 'win') {
      v.winners = (g.winners || []).map((w) => who(g, w));
      v.youWon = !!id && (g.winners || []).includes(id);
      v.board = board(g);
    }
    return v;
  }

  function dropPlayer(id, message) {
    for (const [t, pid] of game.tokens) if (pid === id) game.tokens.delete(t);
    const set = game.sockets.get(id);
    if (set) for (const c of set) { c.send({ type: message }); c.close(); }
    game.sockets.delete(id);
  }

  // ---- Ajax actions (X4) ----
  const actions = {
    // L2, L7: join, or come back with the stored token.
    join(req, body) {
      if (!body.code || body.code !== game.lobby.code) return { status: 404, json: { ok: false, reason: 'no_game' } };
      const back = game.tokens.get(String(body.token || ''));
      if (back && game.lobby.players.some((p) => p.id === back)) return { json: { ok: true, token: body.token, playerId: back } };
      const ip = clientIp(req);
      const now = Date.now();
      const recent = (joinsByIp.get(ip) || []).filter((t) => now - t < 60000);
      if (recent.length >= 20) return { status: 429, json: { ok: false, reason: 'slow_down' } };
      joinsByIp.set(ip, [...recent, now]);
      const r = L.join(game.lobby, body.name);
      if (!r.ok) return { json: r };
      const token = crypto.randomBytes(16).toString('base64url');
      game.tokens.set(token, r.player.id);
      return { json: { ok: true, token, playerId: r.player.id } };
    },
    host: (req, body, id) => ({ json: L.volunteerHost(game.lobby, id) }),
    ready: (req, body, id) => ({ json: L.setReady(game.lobby, id, body.ready) }),
    start(req, body, id) {
      const r = L.start(game.lobby, id);
      if (r.ok) startGame(game);
      return { json: r };
    },
    // R1: the first song starts once everyone taps Got it. There is no timer.
    gotIt(req, body, id) {
      const rd = game.round;
      if (!rd || rd.phase !== 'rules') return { json: { ok: false, reason: 'not_now' } };
      rd.gotIt.add(id);
      if (game.lobby.players.every((p) => rd.gotIt.has(p.id))) startRound(game);
      else broadcast();
      return { json: { ok: true } };
    },
    // R1 (Proposed): the host can start the first song without waiting, if someone has wandered off.
    rulesDone(req, body, id) {
      const rd = game.round;
      if (id !== game.lobby.hostId) return { json: { ok: false, reason: 'not_host' } };
      if (!rd || rd.phase !== 'rules') return { json: { ok: false, reason: 'not_now' } };
      startRound(game);
      return { json: { ok: true } };
    },
    // R6: Before or After, locked on the first tap.
    answer(req, body, id) {
      const rd = game.round;
      if (!rd || rd.phase !== 'answer') return { json: { ok: false, reason: 'not_now' } };
      if (rd.answers[id]) return { json: { ok: false, reason: 'locked' } };
      if (body.choice !== 'before' && body.choice !== 'after') return { json: { ok: false, reason: 'bad_choice' } };
      rd.answers[id] = body.choice;
      // Edge case: everyone connected has answered, so reveal straight away.
      if (connectedIds(game).every((pid) => rd.answers[pid])) resolveRound(game);
      else broadcast();
      return { json: { ok: true } };
    },
    // T3, T5: put the block in a gap. It can move until Lock in. Only this player is told (S3).
    place(req, body, id) {
      const rd = game.round;
      if (!rd || rd.phase !== 'place') return { json: { ok: false, reason: 'not_now' } };
      if (!canPlace(game, id)) return { json: { ok: false, reason: 'not_playing' } };
      if (rd.locked.has(id)) return { json: { ok: false, reason: 'locked' } };
      const gap = Number(body.gap);
      if (!R.validGap(liveTiles(game, id), gap)) return { json: { ok: false, reason: 'bad_gap' } };
      rd.placements[id] = { gap, at: Date.now() };
      return { json: { ok: true, gap } };
    },
    // T5: Lock in. After this the placement cannot change.
    lock(req, body, id) {
      const rd = game.round;
      if (!rd || rd.phase !== 'place') return { json: { ok: false, reason: 'not_now' } };
      if (!canPlace(game, id)) return { json: { ok: false, reason: 'not_playing' } };
      if (!rd.placements[id]) return { json: { ok: false, reason: 'not_placed' } };
      if (rd.locked.has(id)) return { json: { ok: false, reason: 'locked' } };
      rd.locked.add(id);
      if (game.tb) {
        const tb = game.tb;
        if (R.placementCorrect(tb.tiles, rd.placements[id].gap, rd.song.year)) resolveTiebreak(game, false); // S5: first right wins
        else {
          tb.out.add(id); // S5: a wrong placement is out of this tiebreaker
          if (tb.players.every((p) => tb.out.has(p))) resolveTiebreak(game, false);
          else broadcast();
        }
        return { json: { ok: true } };
      }
      const waiting = connectedIds(game).filter((pid) => !rd.locked.has(pid));
      if (!waiting.length) resolvePlace(game); // everyone connected has locked in
      else broadcast();
      return { json: { ok: true } };
    },
    // S6: the host can skip ahead from the reveal.
    next(req, body, id) {
      const rd = game.round;
      if (id !== game.lobby.hostId || !rd || rd.phase !== 'reveal') return { json: { ok: false, reason: 'not_now' } };
      afterReveal(game);
      return { json: { ok: true } };
    },
    // S8: Play again takes everyone back to the lobby with the same names; streaks reset at the next start.
    // Proposed: the host taps it, so nobody is pulled off the win screen by someone else.
    playAgain(req, body, id) {
      const rd = game.round;
      if (id !== game.lobby.hostId) return { json: { ok: false, reason: 'not_host' } };
      if (!rd || rd.phase !== 'win') return { json: { ok: false, reason: 'not_now' } };
      clearTimeout(rd.timer);
      game.round = null;
      game.scores = {};
      game.winners = null;
      L.playAgain(game.lobby);
      broadcast();
      return { json: { ok: true } };
    },
    remove(req, body, id) {
      const r = L.removePlayer(game.lobby, id, body.target);
      if (r.ok) dropPlayer(body.target, 'removed');
      return { json: r };
    },
    leave(req, body, id) {
      if (id === game.lobby.hostId && spotify) spotify.signOut(); // L12
      const r = L.leave(game.lobby, id);
      if (r.ok) dropPlayer(id, 'left');
      return { json: r };
    },
    // Sound check (M5, R2): the host can play the test clip as often as they like before the start,
    // for example while pairing a speaker. Tapping again restarts it. Proposed.
    testClip(req, body, id) {
      if (id !== game.lobby.hostId) return { json: { ok: false, reason: 'not_host' } };
      return { json: playTestClip() };
    },
    // DEV only, and only without a real Spotify app: stands in for the sign-in.
    devSpotify(req, body, id) {
      if (!DEV || spotify) return { status: 404, json: { ok: false, reason: 'not_found' } };
      return { json: L.connectSpotify(game.lobby, id, { premium: true, deviceId: 'dev-music-screen' }) };
    },
  };

  // ---- Online mode: host PIN, sessions and lockouts (O4, O5, O7) ----
  const sessions = new Set();           // cookie tokens, in memory
  const pinFails = new Map();           // address -> [timestamps]
  let pinFailsAll = [];                 // every wrong guess
  const WINDOW = 15 * 60 * 1000;

  // O7: behind a hosting proxy the real client is the last X-Forwarded-For entry.
  function clientIp(req) {
    if (online) {
      const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (xff.length) return xff[xff.length - 1];
    }
    return req.socket.remoteAddress;
  }
  function cookieOf(req, name) {
    const m = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
    return m ? m.slice(name.length + 1) : '';
  }
  // The music screen and host controls: the laptop itself in local mode (L1, M13), the PIN session online (O4).
  function isScreen(req) {
    if (!online) return isLaptop(req);
    return sessions.has(cookieOf(req, 'mm_screen'));
  }
  function samePin(a, b) {
    const ha = crypto.createHash('sha256').update(String(a)).digest();
    const hb = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
  }
  function pinLocked(ip) {
    const now = Date.now();
    pinFailsAll = pinFailsAll.filter((t) => now - t < WINDOW);
    const mine = (pinFails.get(ip) || []).filter((t) => now - t < WINDOW);
    pinFails.set(ip, mine);
    return mine.length >= 5 || pinFailsAll.length >= 30;
  }
  function tryPin(req, pin) {
    const ip = clientIp(req);
    if (pinLocked(ip)) return { status: 429, ok: false };
    if (!samePin(pin, hostPin)) {
      pinFails.get(ip).push(Date.now());
      pinFailsAll.push(Date.now());
      return { status: 401, ok: false };
    }
    const token = crypto.randomBytes(24).toString('base64url');
    sessions.add(token);
    const secure = publicUrl.startsWith('https:') ? '; Secure' : '';
    return { status: 200, ok: true, cookie: `mm_screen=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}` };
  }
  const PIN_PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>I Am the Music Man</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a14;color:#f3f4f8;font:18px system-ui,sans-serif}
main{width:min(92vw,380px);text-align:center}h1{background:linear-gradient(90deg,#22d3ee,#a78bfa,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
input,button{width:100%;box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid #2a2a44;background:#151528;color:inherit;font:inherit;margin-top:12px}
button{background:linear-gradient(90deg,#22d3ee,#a78bfa);color:#0a0a14;font-weight:700;border:0}#e{color:#fb923c;min-height:1.4em}</style></head>
<body><main><h1>I Am the Music Man</h1><p>Enter the host PIN to open the music screen. Players join with the QR code.</p>
<form id="f"><input id="p" type="password" autocomplete="current-password" aria-label="Host PIN" placeholder="Host PIN" autofocus><button>Open music screen</button></form><p id="e" role="alert"></p></main>
<script>document.getElementById('f').onsubmit=async function(ev){ev.preventDefault();var r=await fetch('/api/screen/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:document.getElementById('p').value})});
if(r.ok){location.reload();}else{document.getElementById('e').textContent=r.status===429?'Too many wrong tries. Wait 15 minutes.':'That PIN is not right.';}};</script></body></html>`;

  function send(res, status, type, data, extra) {
    // O9: basic security headers online.
    const sec = online ? { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' } : {};
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...sec, ...(extra || {}) });
    res.end(data);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (d) => { raw += d; if (raw.length > 2048) req.destroy(); });
      req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); } });
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    if (req.method === 'GET' && p === '/') {
      // The music screen belongs to the laptop only (L1, M13).
      if (online && !isScreen(req)) return send(res, 200, 'text/html; charset=utf-8', PIN_PAGE); // O4
      if (!isScreen(req)) return send(res, 403, 'text/plain; charset=utf-8', 'Scan the QR code on the laptop screen to join.');
      if (!game) newGame();
      return send(res, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(PUBLIC, 'music.html')));
    }
    if (req.method === 'GET' && p.startsWith('/j/')) {
      return send(res, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(PUBLIC, 'play.html')));
    }
    // D15: Pip's timing and lines run on the phone, from the same tested file as the server's.
    if (req.method === 'GET' && p === '/frog.js') {
      return send(res, 200, 'text/javascript; charset=utf-8', fs.readFileSync(path.join(__dirname, 'frog.js')));
    }
    if (req.method === 'GET' && STATIC[p.slice(1)]) {
      return send(res, 200, STATIC[p.slice(1)], fs.readFileSync(path.join(PUBLIC, p.slice(1))));
    }
    if (req.method === 'POST' && p === '/api/screen/login') {
      if (!online) return send(res, 404, 'text/plain; charset=utf-8', 'Not found');
      const body = await readBody(req);
      const r = tryPin(req, body.pin);
      return send(res, r.status, 'application/json', JSON.stringify({ ok: r.ok }), r.cookie ? { 'Set-Cookie': r.cookie } : undefined);
    }
    if (req.method === 'POST' && p === '/api/new-game') {
      if (!isScreen(req)) return send(res, 403, 'application/json', '{"ok":false}');
      newGame();
      return send(res, 200, 'application/json', '{"ok":true}');
    }
    // ---- Spotify sign-in from the host's phone (M1) ----
    if (req.method === 'GET' && p === '/spotify/login') {
      const id = game && game.tokens.get(url.searchParams.get('t') || '');
      if (!spotify || !id || id !== game.lobby.hostId) return send(res, 403, 'text/plain; charset=utf-8', 'Only the host can connect Spotify.');
      game.spotifyError = null;
      const returnTo = online ? `${publicUrl}/spotify/callback` : `http://${lanAddress()}:${server.address().port}/spotify/callback`;
      res.writeHead(302, { Location: spotify.loginUrl({ playerId: id, returnTo }), 'Referrer-Policy': 'no-referrer' });
      return res.end();
    }
    if (req.method === 'GET' && p === '/spotify/callback') {
      const back = () => { res.writeHead(302, { Location: game ? `/j/${game.lobby.code}` : '/' }); res.end(); };
      if (!spotify || !game) return back();
      try {
        if (url.searchParams.get('error')) throw new Error('declined');
        const playerId = await spotify.finishLogin({ code: url.searchParams.get('code'), state: url.searchParams.get('state') });
        if (playerId !== game.lobby.hostId) { spotify.signOut(); throw new Error('not_host'); }
        if (!(await spotify.isPremium())) { game.spotifyWho = spotify.who(); console.error('Spotify plan seen:', (spotify.who() || {}).plan); spotify.signOut(); game.spotifyError = 'premium_required'; }
      } catch (e) {
        game.spotifyError = game.spotifyError || (e.message === 'declined' ? 'declined' : 'sign_in_failed');
        console.error('Spotify sign-in:', e.message);
      }
      broadcast();
      return back();
    }
    // The music screen's browser player (M13). Laptop only, never a player page (N6).
    if (p === '/api/screen/token' && req.method === 'POST') {
      if (!isScreen(req) || !spotify) return send(res, 403, 'application/json', '{"ok":false}');
      try { return send(res, 200, 'application/json', JSON.stringify({ ok: true, token: await spotify.accessToken() })); }
      catch { return send(res, 200, 'application/json', '{"ok":false}'); }
    }
    // The same sound check from the laptop, where a speaker is usually being set up. Proposed.
    if (p === '/api/screen/test' && req.method === 'POST') {
      if (!isScreen(req) || !game) return send(res, 403, 'application/json', '{"ok":false}');
      return send(res, 200, 'application/json', JSON.stringify(playTestClip()));
    }

    if (p === '/api/screen/device' && req.method === 'POST') {
      if (!isScreen(req) || !spotify || !game) return send(res, 403, 'application/json', '{"ok":false}');
      const body = await readBody(req);
      const out = spotify.signedIn()
        ? L.connectSpotify(game.lobby, game.lobby.hostId, { premium: true, deviceId: String(body.deviceId || '') })
        : { ok: false, reason: 'not_signed_in' };
      broadcast();
      return send(res, 200, 'application/json', JSON.stringify(out));
    }

    if (req.method === 'POST' && p.startsWith('/api/')) {
      const name = p.slice(5);
      if (!game || !Object.hasOwn(actions, name)) return send(res, 404, 'application/json', '{"ok":false,"reason":"not_found"}');
      const body = await readBody(req);
      const id = name === 'join' ? null : playerFor(req);
      if (name !== 'join' && !id) return send(res, 401, 'application/json', '{"ok":false,"reason":"not_in_lobby"}');
      const out = actions[name](req, body, id);
      broadcast();
      return send(res, out.status || 200, 'application/json', JSON.stringify(out.json));
    }
    send(res, 404, 'text/plain; charset=utf-8', 'Not found');
  });

  // ---- Live updates (X5) ----
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws' || !game) return socket.destroy();
    if (url.searchParams.get('screen') === '1') {
      if (!isScreen(req)) return socket.destroy();
      return accept(req, socket, (c) => {
        screens.add(c);
        c.on('close', () => screens.delete(c));
        c.send({ type: 'screen', view: screenView() });
      });
    }
    const id = game.tokens.get(url.searchParams.get('token') || '');
    if (!id) return socket.destroy();
    accept(req, socket, (c) => {
      if (!game.sockets.has(id)) game.sockets.set(id, new Set());
      game.sockets.get(id).add(c);
      c.on('close', () => { const s = game.sockets.get(id); if (s) s.delete(c); });
      c.send({ type: 'view', view: playerView(id) });
    });
  });

  return {
    server,
    listen: () => new Promise((r, reject) => {
      server.once('error', reject);
      server.listen(port, () => { server.off('error', reject); if (!game) newGame(); r(server.address().port); });
    }),
    close: () => new Promise((r) => { if (game) { clearTimeout(game.fakeTimer); if (game.round) clearTimeout(game.round.timer); if (game.builder) game.builder.stop(); } server.closeAllConnections(); server.close(r); }),
    link: () => joinLink(),
    songsOn: !!songSources,
    takeSong: () => (game && game.builder ? game.builder.take() : null), // for the round code (slice 4)
  };
}

if (require.main === module) {
  let app;
  try { app = createServer({ port: Number(process.env.PORT || 8888) }); }
  catch (e) { console.error(`The game could not start: ${e.message}`); process.exit(1); }
  app.listen().then((port) => {
    const ONLINE_MODE = process.env.ONLINE === '1';
    console.log(`I Am the Music Man is running${DEV ? ' (test mode: DEV=1)' : ''}${ONLINE_MODE ? ' (online mode)' : ''}.`);
    console.log(app.songsOn ? 'Songs: on (real songs, built in the background).' : `Songs: ${DEV ? 'test stand-in' : 'off'} (set SPOTIFY_CLIENT_SECRET and ANTHROPIC_API_KEY for real songs).`);
    console.log(process.env.SPOTIFY_CLIENT_ID ? 'Spotify: on (host connects from their phone).' : 'Spotify: off (set SPOTIFY_CLIENT_ID to turn it on).');
    if (ONLINE_MODE) {
      console.log(`Music screen:          ${process.env.PUBLIC_URL} (needs the host PIN)`);
      console.log(`Spotify return address to register: ${String(process.env.PUBLIC_URL).replace(/\/+$/, '')}/spotify/callback`);
    } else {
      console.log(`On this laptop, open:  http://127.0.0.1:${port}`);
    }
    console.log(`Players join at:       ${app.link().replace(/\/j\/.*/, '/j/...')} (scan the QR code)`);
  }).catch((e) => {
    if (e.code === 'EADDRINUSE') console.error(`Port ${e.port} is already in use. An earlier game is probably still running: close that window first.`);
    else console.error(`The game could not start: ${e.message}`);
    process.exit(1);
  });
}

module.exports = { createServer, lanAddress };

