// lobby.test.js - run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../server/lobby');

function setup(names = ['Sam', 'Alex', 'Priya']) {
  const lobby = L.createLobby('K7QX');
  const ids = names.map(n => L.join(lobby, n).player.id);
  return { lobby, ids };
}

test('L10: the lobby stays closed until someone volunteers to host', () => {
  const { lobby, ids } = setup();
  assert.equal(lobby.status, L.STATUS.WAITING_FOR_HOST);
  assert.equal(L.setReady(lobby, ids[1], true).reason, 'lobby_not_open');
  assert.ok(L.volunteerHost(lobby, ids[0]).ok);
  assert.equal(lobby.status, L.STATUS.LOBBY);
});

test('L10: anyone can host, but only the first tap wins', () => {
  const { lobby, ids } = setup();
  assert.ok(L.volunteerHost(lobby, ids[2]).ok);
  assert.equal(L.volunteerHost(lobby, ids[1]).reason, 'host_taken');
  assert.equal(lobby.hostId, ids[2]);
});

test('L5: everyone Ready does not unlock the start until Spotify is connected', () => {
  const { lobby, ids } = setup();
  lobby.songsReady = 10;
  L.volunteerHost(lobby, ids[0]);
  L.setReady(lobby, ids[1], true);
  L.setReady(lobby, ids[2], true);
  assert.deepEqual(L.startBlockers(lobby), ['spotify_not_connected']);
  assert.equal(L.start(lobby, ids[0]).reason, 'blocked');
  assert.ok(L.connectSpotify(lobby, ids[0], { premium: true, deviceId: 'speaker' }).ok);
  assert.deepEqual(L.startBlockers(lobby), []);
});

test('L5: only the host can start', () => {
  const { lobby, ids } = setup();
  lobby.songsReady = 10;
  L.volunteerHost(lobby, ids[0]);
  L.connectSpotify(lobby, ids[0], { premium: true, deviceId: 'speaker' });
  L.setReady(lobby, ids[1], true);
  assert.equal(L.start(lobby, ids[1]).reason, 'not_host');
  assert.ok(L.start(lobby, ids[0]).ok);
  assert.equal(lobby.status, L.STATUS.PLAYING);
});

test('L5 and L11: the host counts as a player, so host plus one Ready player is enough', () => {
  const { lobby, ids } = setup(['Sam', 'Alex']);
  lobby.songsReady = 10;
  L.volunteerHost(lobby, ids[0]);
  L.connectSpotify(lobby, ids[0], { premium: true, deviceId: 'speaker' });
  assert.deepEqual(L.startBlockers(lobby), ['not_enough_ready']);
  L.setReady(lobby, ids[1], true);
  assert.deepEqual(L.startBlockers(lobby), []);
});

test('M8: the start waits for 10 verified songs', () => {
  const { lobby, ids } = setup();
  lobby.songsReady = 9;
  L.volunteerHost(lobby, ids[0]);
  L.connectSpotify(lobby, ids[0], { premium: true, deviceId: 'speaker' });
  L.setReady(lobby, ids[1], true);
  assert.deepEqual(L.startBlockers(lobby), ['game_not_prepared']);
});

test('M1: only the host connects Spotify, and Premium is required', () => {
  const { lobby, ids } = setup();
  L.volunteerHost(lobby, ids[0]);
  assert.equal(L.connectSpotify(lobby, ids[1], { premium: true, deviceId: 'x' }).reason, 'not_host');
  assert.equal(L.connectSpotify(lobby, ids[0], { premium: false, deviceId: 'x' }).reason, 'premium_required');
  assert.equal(L.connectSpotify(lobby, ids[0], { premium: true }).reason, 'device_required');
});

test('L5: 15 players at most, host included', () => {
  const lobby = L.createLobby('K7QX');
  for (let i = 0; i < 15; i++) assert.ok(L.join(lobby, 'P' + i).ok);
  assert.equal(L.join(lobby, 'Late').reason, 'lobby_full');
});

test('L2: duplicate names get a number', () => {
  const lobby = L.createLobby('K7QX');
  L.join(lobby, 'Sam');
  assert.equal(L.join(lobby, 'Sam').player.name, 'Sam2');
});

test('L8: the host can remove players but not themselves', () => {
  const { lobby, ids } = setup();
  L.volunteerHost(lobby, ids[0]);
  assert.equal(L.removePlayer(lobby, ids[1], ids[2]).reason, 'not_host');
  assert.equal(L.removePlayer(lobby, ids[0], ids[0]).reason, 'cannot_remove_host');
  assert.ok(L.removePlayer(lobby, ids[0], ids[2]).ok);
});

test('L12: if the host leaves before the start, the lobby goes back to Who is hosting', () => {
  const { lobby, ids } = setup();
  L.volunteerHost(lobby, ids[0]);
  L.connectSpotify(lobby, ids[0], { premium: true, deviceId: 'speaker' });
  L.hostLeft(lobby);
  assert.equal(lobby.status, L.STATUS.WAITING_FOR_HOST);
  assert.equal(lobby.spotify.connected, false);
  assert.ok(L.volunteerHost(lobby, ids[1]).ok);
});

test('N2 and L13: the host view holds no song details, only the start checklist', () => {
  const { lobby, ids } = setup();
  lobby.songsReady = 4;
  L.volunteerHost(lobby, ids[0]);
  const hostView = JSON.stringify(L.viewFor(lobby, ids[0]));
  const playerView = L.viewFor(lobby, ids[1]);
  assert.doesNotMatch(hostView, /spotify:track|uri|title|artist|year/i);
  assert.equal(playerView.startBlockers, undefined);
  assert.equal(playerView.players.find(p => p.host).name, 'Sam');
});

test('M8: no view shows how many songs are ready', () => {
  const { lobby, ids } = setup();
  lobby.songsReady = 37;
  L.volunteerHost(lobby, ids[0]);
  for (const id of ids) assert.doesNotMatch(JSON.stringify(L.viewFor(lobby, id)), /37|songsReady/);
  assert.equal(L.viewFor(lobby, ids[0]).gamePrepared, true);
});

test('L14: every player gets a random emoji, never shared in a full lobby', () => {
  const lobby = L.createLobby('K7QX');
  for (let i = 0; i < L.MAX_PLAYERS; i++) L.join(lobby, 'P' + i);
  const emoji = lobby.players.map(p => p.emoji);
  assert.equal(new Set(emoji).size, L.MAX_PLAYERS);
  assert.ok(emoji.every(e => L.EMOJI.includes(e)));
  assert.equal(L.viewFor(lobby, lobby.players[0].id).players[0].emoji, emoji[0]);
});

test('L12: the host leaving the lobby reopens Who is hosting and removes them', () => {
  const { lobby, ids } = setup();
  L.volunteerHost(lobby, ids[0]);
  assert.ok(L.leave(lobby, ids[0]).ok);
  assert.equal(lobby.status, L.STATUS.WAITING_FOR_HOST);
  assert.equal(lobby.players.length, 2);
});
