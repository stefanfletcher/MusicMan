// lobby.js - lobby and host rules for I Am the Music Man.
// Pure game logic with no network code, so it can be tested on its own.
// The server (step 6) will call these functions and send the results over WebSockets.
//
// Requirement IDs: L1 to L14, M1, M8, N2 (Requirements Document, 4 December 2026).
// Song counts stay on the server: no view includes them (M8).

const MAX_PLAYERS = 15;   // L5: the host counts as one of the 15
const MIN_READY = 2;      // L5: at least 2 players Ready, host included
const MIN_SONGS = 10;     // M8 (proposed)
const NAME_MAX = 16;      // L2

// L14 (proposed list): friendly emoji only. No people, hands, flags or anything rude.
const EMOJI = ['🦊','🐙','🦄','🌵','🍕','🐸','🦁','🐼','🐝','🦋','🐢','🦖','🐳','🦉','🍉','🍩','🌈','🚀','🎸','🎧','🍄','🌻','🐧','🦩','🐯','🍦','⚡','🎺','🥑','🐨'];

// Lobby status values.
// waiting_for_host: people have joined, nobody has tapped I'll host yet (L10)
// lobby:            a host exists; players can tap Ready (L4, L5)
// playing:          the host has started the game (L6)
const STATUS = { WAITING_FOR_HOST: 'waiting_for_host', LOBBY: 'lobby', PLAYING: 'playing' };

function createLobby(code) {
  return {
    code,
    status: STATUS.WAITING_FOR_HOST,
    hostId: null,
    spotify: { connected: false, premium: false, deviceId: null }, // M1
    songsReady: 0, // updated by the playlist builder (M8)
    players: [],   // { id, name, ready, connected }
    nextId: 1,
  };
}

function fail(reason) { return { ok: false, reason }; }

// L2: display name, 1 to 16 characters, duplicates get a number on the end.
function join(lobby, rawName, rand = Math.random) {
  if (lobby.status === STATUS.PLAYING) return fail('game_in_progress'); // L6
  if (lobby.players.length >= MAX_PLAYERS) return fail('lobby_full');   // L5
  const base = String(rawName || '').trim().slice(0, NAME_MAX);
  if (!base) return fail('name_required');
  let name = base;
  for (let n = 2; lobby.players.some(p => p.name === name); n++) {
    const suffix = String(n);
    name = base.slice(0, NAME_MAX - suffix.length) + suffix;
  }
  // L14: a random emoji that nobody else in the lobby has.
  const free = EMOJI.filter(e => !lobby.players.some(p => p.emoji === e));
  const emoji = free[Math.floor(rand() * free.length)];
  const player = { id: 'p' + lobby.nextId++, name, emoji, ready: false, connected: true };
  lobby.players.push(player);
  return { ok: true, player };
}

// L10: anyone who has joined can become host. The first tap wins.
// The lobby only opens once a host exists.
function volunteerHost(lobby, playerId) {
  if (!find(lobby, playerId)) return fail('not_in_lobby');
  if (lobby.hostId) return fail('host_taken');
  lobby.hostId = playerId;
  lobby.status = STATUS.LOBBY;
  return { ok: true };
}

// M1: called after the host's Spotify sign-in and device choice succeed.
// Only the host may connect, and the account must be Premium.
function connectSpotify(lobby, playerId, { premium, deviceId }) {
  if (playerId !== lobby.hostId) return fail('not_host');
  if (!premium) return fail('premium_required');
  if (!deviceId) return fail('device_required');
  lobby.spotify = { connected: true, premium: true, deviceId };
  return { ok: true };
}

// L4: Ready can be tapped and undone in the lobby.
// Players may tap Ready before the host has connected Spotify; it does not start anything.
function setReady(lobby, playerId, ready) {
  if (lobby.status !== STATUS.LOBBY) return fail('lobby_not_open');
  const p = find(lobby, playerId);
  if (!p) return fail('not_in_lobby');
  if (playerId === lobby.hostId) return fail('host_ready_is_automatic');
  p.ready = !!ready;
  return { ok: true };
}

// L5: the host counts as Ready once Spotify is connected.
function isReady(lobby, p) {
  return p.id === lobby.hostId ? lobby.spotify.connected : p.ready;
}

// L5: what still blocks the start. An empty list means the host may start.
// The host's lobby screen shows this as its checklist.
function startBlockers(lobby) {
  const blockers = [];
  if (!lobby.hostId) blockers.push('no_host');
  if (!lobby.spotify.connected) blockers.push('spotify_not_connected');
  const readyCount = lobby.players.filter(p => isReady(lobby, p)).length;
  if (readyCount < MIN_READY) blockers.push('not_enough_ready');
  if (lobby.songsReady < MIN_SONGS) blockers.push('game_not_prepared');
  return blockers;
}

// L5: only the host starts the game, and only when nothing blocks it.
// Everyone tapping Ready never starts the game by itself.
function start(lobby, playerId) {
  if (playerId !== lobby.hostId) return fail('not_host');
  const blockers = startBlockers(lobby);
  if (blockers.length) return { ok: false, reason: 'blocked', blockers };
  lobby.status = STATUS.PLAYING;
  return { ok: true };
}

// L8: the host can remove a player before the start, but not themselves.
function removePlayer(lobby, hostId, targetId) {
  if (hostId !== lobby.hostId) return fail('not_host');
  if (targetId === lobby.hostId) return fail('cannot_remove_host');
  if (lobby.status === STATUS.PLAYING) return fail('game_in_progress');
  const before = lobby.players.length;
  lobby.players = lobby.players.filter(p => p.id !== targetId);
  return lobby.players.length < before ? { ok: true } : fail('not_in_lobby');
}

// L12: if the host leaves, hosting and the Spotify link are cleared.
// Before the start, the lobby goes back to "Who's hosting?".
// During play the game does not pause (pausing was removed on 5 December 2026).
function hostLeft(lobby) {
  lobby.hostId = null;
  lobby.spotify = { connected: false, premium: false, deviceId: null };
  if (lobby.status === STATUS.LOBBY) lobby.status = STATUS.WAITING_FOR_HOST;
  return { ok: true };
}

// N2 and L13: what one device is allowed to see. The host gets the same view as
// everyone else, plus the start checklist. No device, the host's included, is ever
// sent a track URI, title, artist or year from here.
function viewFor(lobby, playerId) {
  const isHost = playerId === lobby.hostId;
  const view = {
    code: lobby.code,
    status: lobby.status,
    you: playerId,
    isHost,
    host: lobby.hostId ? find(lobby, lobby.hostId).name : null,
    spotifyConnected: lobby.spotify.connected,
    players: lobby.players.map(p => ({
      id: p.id, name: p.name, emoji: p.emoji, host: p.id === lobby.hostId, ready: isReady(lobby, p),
    })),
  };
  if (isHost) {
    // M8: the host sees only whether the game is prepared, never how many songs are ready.
    view.gamePrepared = lobby.songsReady >= MIN_SONGS;
    view.startBlockers = startBlockers(lobby);
  }
  return view;
}

// L12: a player leaves (taps Leave, or closes the game for good).
// If it was the host, hosting and the Spotify link are cleared first.
function leave(lobby, playerId) {
  if (!find(lobby, playerId)) return fail('not_in_lobby');
  if (playerId === lobby.hostId) hostLeft(lobby);
  lobby.players = lobby.players.filter(p => p.id !== playerId);
  return { ok: true };
}

// S8: Play again. Back to the lobby with the same players and emoji (L14).
// Everyone taps Ready again; the host stays Ready while Spotify is connected.
function playAgain(lobby) {
  lobby.status = lobby.hostId ? STATUS.LOBBY : STATUS.WAITING_FOR_HOST;
  for (const p of lobby.players) p.ready = false;
  return { ok: true };
}

function find(lobby, id) { return lobby.players.find(p => p.id === id); }

module.exports = {
  STATUS, MAX_PLAYERS, MIN_READY, MIN_SONGS, EMOJI,
  createLobby, join, volunteerHost, connectSpotify, setReady,
  startBlockers, start, removePlayer, hostLeft, leave, viewFor, playAgain,
};
