// server.test.js - slice 1 end to end: QR join to Start, over real HTTP and WebSockets.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DEV = '1';
process.env.FAKE_SONGS_MS = '50';
const { createServer } = require('../server/index');

async function boot() {
  const app = createServer({ port: 0 });
  const port = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const code = app.link().split('/j/')[1];
  const post = async (name, body, token) => {
    const r = await fetch(`${base}/api/${name}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-token': token || '' }, body: JSON.stringify(body || {}),
    });
    return r.json();
  };
  return { app, port, base, code, post };
}

function socket(port, query) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
  const messages = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    messages.push(m);
    for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  };
  const next = (test) => {
    const hit = messages.find(test);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      waiters.push({ test, resolve });
      setTimeout(() => reject(new Error("timed out waiting for message")), 25000);
    });
  };
  return { ws, messages, next };
}

test('L1: the music screen opens on the laptop and shows a join link with the code inside', async () => {
  const { app, base, code } = await boot();
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Scan to join/);
  assert.ok(code.length >= 16);
  await app.close();
});

test('Slice 1: join, host, connect, Ready and Start, with live updates', async () => {
  const { app, port, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  const alex = await post('join', { code, name: 'Alex' });
  assert.ok(sam.ok && alex.ok);

  const samWs = socket(port, 'token=' + sam.token);
  const screen = socket(port, 'screen=1');
  await samWs.next((m) => m.type === 'view' && m.view.status === 'waiting_for_host');

  assert.equal((await post('ready', { ready: true }, alex.token)).reason, 'lobby_not_open'); // L10
  assert.ok((await post('host', {}, sam.token)).ok);
  assert.equal((await post('host', {}, alex.token)).reason, 'host_taken');

  assert.ok((await post('ready', { ready: true }, alex.token)).ok);
  assert.equal((await post('start', {}, sam.token)).ok, false); // L5: Spotify not connected
  assert.ok((await post('devSpotify', {}, sam.token)).ok);
  await samWs.next((m) => m.type === 'view' && m.view.gamePrepared && m.view.startBlockers.length === 0);

  assert.equal((await post('start', {}, alex.token)).reason, 'not_host');
  assert.ok((await post('start', {}, sam.token)).ok);
  await screen.next((m) => m.type === 'screen' && m.view.status === 'playing');

  // L6: late joiners are turned away
  assert.equal((await post('join', { code, name: 'Late' })).reason, 'game_in_progress');

  // N2, M8: no message to any device carries song details or the song count
  const all = JSON.stringify([...samWs.messages, ...screen.messages]);
  assert.doesNotMatch(all, /songsReady|spotify:track|"title"|"artist"|"year"/);

  samWs.ws.close(); screen.ws.close();
  await app.close();
});

test('L7: opening the link again with the stored token keeps the same player', async () => {
  const { app, code, post } = await boot();
  const a = await post('join', { code, name: 'Priya' });
  const again = await post('join', { code, token: a.token });
  assert.equal(again.playerId, a.playerId);
  await app.close();
});

test('L1: a wrong code cannot join, and actions need a valid token', async () => {
  const { app, post } = await boot();
  assert.equal((await post('join', { code: 'guess', name: 'X' })).reason, 'no_game');
  assert.equal((await post('host', {}, 'made-up')).reason, 'not_in_lobby');
  await app.close();
});

test('L8: a removed player is told and their token stops working', async () => {
  const { app, port, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  const jo = await post('join', { code, name: 'Jo' });
  await post('host', {}, sam.token);
  const joWs = socket(port, 'token=' + jo.token);
  await joWs.next((m) => m.type === 'view');
  assert.ok((await post('remove', { target: jo.playerId }, sam.token)).ok);
  await joWs.next((m) => m.type === 'removed');
  assert.equal((await post('ready', { ready: true }, jo.token)).reason, 'not_in_lobby');
  await app.close();
});

test('M8: with real song sources, the game is prepared by the builder and no count reaches a page', async () => {
  let n = 0;
  const songSources = {
    async askAi(years) { return years.map((y) => ({ year: y, songs: [{ title: 'T' + (++n), artist: 'A', year: y }] })); },
    async findTrack(s) { return { uri: 'spotify:track:' + s.title, spotifyAlbumYear: s.year }; },
    async verifyYear(s) { return s.year; },
  };
  const app = createServer({ port: 0, songSources });
  const port = await app.listen();
  const code = app.link().split('/j/')[1];
  const r = await (await fetch(`http://127.0.0.1:${port}/api/join`, { method: 'POST', body: JSON.stringify({ code, name: 'Sam' }) })).json();
  await fetch(`http://127.0.0.1:${port}/api/host`, { method: 'POST', headers: { 'x-token': r.token } });
  const s = socket(port, 'token=' + r.token);
  const m = await s.next((x) => x.type === 'view' && x.view.gamePrepared);
  assert.doesNotMatch(JSON.stringify(s.messages), /spotify:track|songsReady|"year"/);
  assert.equal(m.view.songsAvailable, true);
  const song = app.takeSong();
  assert.match(song.uri, /^spotify:track:/);
  s.ws.close();
  await app.close();
});

test('R1 to S9: round 1 runs from rules to reveal, and the year only appears at the reveal (N2)', async () => {
  const { app, port, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  const alex = await post('join', { code, name: 'Alex' });
  const samWs = socket(port, 'token=' + sam.token);
  const alexWs = socket(port, 'token=' + alex.token);
  await post('host', {}, sam.token);
  await post('devSpotify', {}, sam.token);
  await post('ready', { ready: true }, alex.token);
  await samWs.next((m) => m.view && m.view.gamePrepared);
  assert.ok((await post('start', {}, sam.token)).ok);
  const rules = (await alexWs.next((m) => m.view.round && m.view.round.phase === 'rules')).view.round;
  assert.equal(rules.endsAt, null); // R1: no timer on the rules screen
  assert.equal((await post('rulesDone', {}, alex.token)).reason, 'not_host'); // only the host can skip ahead
  await post('gotIt', {}, sam.token);
  const half = await alexWs.next((m) => m.view.round && m.view.round.gotItCount === 1);
  assert.equal(half.view.round.players, 2);
  await post('gotIt', {}, alex.token);
  await alexWs.next((m) => m.view.round && m.view.round.phase === 'listening');
  const before = JSON.stringify(alexWs.messages);
  assert.doesNotMatch(before, /songYear|songTitle|songArtist|"uri"/); // R3: nothing about the song before the reveal
  assert.equal((await post('answer', { choice: 'before' }, alex.token)).reason, 'not_now');
  await alexWs.next((m) => m.view.round && m.view.round.phase === 'answer'); // after 15 s of test-mode listening
  assert.ok((await post('answer', { choice: 'before' }, alex.token)).ok);
  assert.equal((await post('answer', { choice: 'after' }, alex.token)).reason, 'locked'); // R6
  assert.doesNotMatch(JSON.stringify(samWs.messages), /"myAnswer":"before"/); // nobody sees another's answer
  await post('answer', { choice: 'after' }, sam.token);
  const rev = await alexWs.next((m) => m.view.round && m.view.round.phase === 'reveal');
  const r = rev.view.round;
  assert.ok(r.songYear >= 1920 && r.songYear <= 2026);
  assert.equal(r.songTitle, 'Test song'); // S3: title and artist from the reveal
  assert.equal(r.songArtist, 'Test mode');
  assert.doesNotMatch(JSON.stringify(rev), /"uri"|spotify:track/); // L13: never the URI
  assert.equal(r.myRight, r.songYear < r.prompt);
  assert.equal(r.board.length, 2);
  assert.equal(r.board.some((p) => 'answer' in p || 'myAnswer' in p), false); // S3
  assert.deepEqual(r.tiles, [Math.min(r.prompt, r.songYear), Math.max(r.prompt, r.songYear)]); // R9
  assert.ok((await post('next', {}, sam.token)).ok);
  await alexWs.next((m) => m.view.round && m.view.round.phase === 'leader');
  samWs.ws.close(); alexWs.ws.close();
  await app.close();
});
