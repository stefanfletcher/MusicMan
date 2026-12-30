// game.test.js - slice 5 end to end: personal timelines, privacy, the 10-tile win, tiebreaker and Play again.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DEV = '1';
process.env.FAKE_SONGS_MS = '30';
const { createServer } = require('../server/index');
const R = require('../server/round');

const TIMES = { listening: 40, answer: 3000, place: 3000, reveal: 40, leader: 40 };

async function boot(years) {
  let n = 0;
  const app = createServer({ port: 0, times: TIMES, target: 2, testSong: () => ({ uri: 'dev', year: years[n++ % years.length], title: 'T', artist: 'A' }) });
  const port = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const code = app.link().split('/j/')[1];
  const post = async (name, body, token) => (await fetch(`${base}/api/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-token': token || '' }, body: JSON.stringify(body || {}),
  })).json();
  return { app, port, code, post };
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
  // Only messages after `from` count, so earlier rounds do not match.
  const next = (test, from = 0) => {
    const hit = messages.slice(from).find(test);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      waiters.push({ test, resolve });
      setTimeout(() => reject(new Error('timed out waiting for message')), 8000);
    });
  };
  return { ws, messages, next };
}

const phaseIs = (ph, extra = () => true) => (m) => m.type === 'view' && m.view.round && m.view.round.phase === ph && extra(m.view.round);

// The right gap for a year, and a wrong one (T7).
const rightGap = (tiles, y) => [...Array(tiles.length + 1).keys()].find((g) => R.placementCorrect(tiles, g, y));
const wrongGap = (tiles, y) => [...Array(tiles.length + 1).keys()].find((g) => !R.placementCorrect(tiles, g, y));

async function startedGame(years) {
  const b = await boot(years);
  const { code, post, port } = b;
  const sam = await post('join', { code, name: 'Sam' });
  const alex = await post('join', { code, name: 'Alex' });
  await post('host', {}, sam.token);
  await post('devSpotify', {}, sam.token);
  await post('ready', { ready: true }, alex.token);
  const s = socket(port, 'token=' + sam.token);
  const a = socket(port, 'token=' + alex.token);
  await s.next((m) => m.view && m.view.gamePrepared);
  assert.ok((await post('start', {}, sam.token)).ok);
  await a.next(phaseIs('rules'));
  await post('gotIt', {}, sam.token);
  await post('gotIt', {}, alex.token);
  return { ...b, sam, alex, s, a };
}

async function round1(g, samRight, alexRight) {
  const r = (await g.a.next(phaseIs('answer'))).view.round;
  const right = 1980 < r.prompt ? 'before' : 'after';
  const wrong = right === 'before' ? 'after' : 'before';
  await g.post('answer', { choice: samRight ? right : wrong }, g.sam.token);
  await g.post('answer', { choice: alexRight ? right : wrong }, g.alex.token);
  return (await g.a.next(phaseIs('reveal'))).view.round;
}

test('T1 to T8, S2, S3, S4, S8: timelines start from round 1, placements stay private, and the first to the target in tiles wins', async () => {
  const g = await startedGame([1980, 1990, 2000]);
  const rev1 = await round1(g, true, false);
  assert.deepEqual(rev1.tiles, R.addTile([rev1.prompt], 1980)); // R9: the first two tiles

  const mark = g.a.messages.length;
  const place = (await g.a.next(phaseIs('place'), mark)).view.round;
  assert.equal(place.number, 2);
  assert.deepEqual(place.tiles, [rev1.prompt]); // T1: Alex was wrong in round 1, so only the shown year
  assert.equal(place.total, TIMES.place / 1000);
  assert.equal(JSON.stringify(place).includes('1990'), false); // N2: no year before the reveal

  assert.equal((await g.post('lock', {}, g.sam.token)).reason, 'not_placed');
  assert.equal((await g.post('place', { gap: 99 }, g.sam.token)).reason, 'bad_gap');
  const samPlace = (await g.s.next(phaseIs('place'), mark)).view.round;
  assert.deepEqual(samPlace.tiles, rev1.tiles); // T1: Sam was right in round 1, so the shown year and 1980
  assert.ok((await g.post('place', { gap: wrongGap(samPlace.tiles, 1990) }, g.sam.token)).ok);
  assert.ok((await g.post('place', { gap: rightGap(samPlace.tiles, 1990) }, g.sam.token)).ok); // T5: can move before Lock in
  assert.ok((await g.post('lock', {}, g.sam.token)).ok);
  assert.equal((await g.post('place', { gap: 0 }, g.sam.token)).reason, 'locked'); // T5: no change after Lock in
  const locked = await g.a.next(phaseIs('place', (r) => r.locked === 1), mark);
  assert.equal(locked.view.round.myGap, null); // S3: Alex never sees where Sam placed
  assert.equal(JSON.stringify(g.a.messages.slice(mark)).includes('placements'), false);

  await g.post('place', { gap: wrongGap(place.tiles, 1990) }, g.alex.token);
  await g.post('lock', {}, g.alex.token); // S2: all locked in, so the reveal comes at once

  // S4, S9: Sam reaches 2 in a row and wins; the leader screen is skipped.
  const win = (await g.s.next(phaseIs('win'))).view.round;
  assert.deepEqual(win.winners.map((w) => w.name), ['Sam']);
  assert.equal(win.youWon, true);
  assert.equal(g.s.messages.some(phaseIs('leader', (r) => r.number === 2)), false);
  const alexWin = (await g.a.next(phaseIs('win'))).view.round;
  assert.equal(alexWin.youWon, false);
  const rev2 = g.a.messages.map((m) => m.view && m.view.round).find((r) => r && r.phase === 'reveal' && r.number === 2);
  assert.deepEqual(rev2.tiles, R.addTile(rev1.tiles, 1990)); // the full correct timeline
  assert.equal(rev2.myRight, false);
  assert.deepEqual(rev2.myTiles, [rev1.prompt]); // T8: a wrong placement is left off Alex's own timeline
  const samRev2 = g.s.messages.map((m) => m.view && m.view.round).find((r) => r && r.phase === 'reveal' && r.number === 2);
  assert.deepEqual(samRev2.myTiles, R.addTile(rev1.tiles, 1990)); // Sam was right twice: shown year, 1980 and 1990

  // S8: Play again, host only, back to the lobby with the same names.
  assert.equal((await g.post('playAgain', {}, g.alex.token)).reason, 'not_host');
  const before = g.a.messages.length;
  assert.ok((await g.post('playAgain', {}, g.sam.token)).ok);
  const lobby = (await g.a.next((m) => m.type === 'view' && m.view.status === 'lobby', before)).view;
  assert.equal(lobby.round, null);
  assert.deepEqual(lobby.players.map((p) => p.name), ['Sam', 'Alex']);
  assert.equal(lobby.players.find((p) => p.name === 'Alex').ready, false);
  g.s.ws.close(); g.a.ws.close();
  await g.app.close();
});

test('T6: a block placed but not locked locks by itself; no block counts as wrong', async () => {
  const g = await startedGame([1980, 1990]);
  await round1(g, true, true);
  const mark = g.a.messages.length;
  const place = (await g.a.next(phaseIs('place'), mark)).view.round;
  await g.post('place', { gap: rightGap(place.tiles, 1990) }, g.sam.token); // never locked; Alex never places
  const rev = (await g.a.next(phaseIs('reveal'), mark)).view.round;
  assert.deepEqual(rev.board.map((p) => [p.name, p.right]).sort(), [['Alex', false], ['Sam', true]]);
  g.s.ws.close(); g.a.ws.close();
  await g.app.close();
});

test('T1, T8, S4: each player places on their own timeline, and wrong answers do not reset tiles already won', async () => {
  // Target 2: Sam gets round 1 wrong, then two right; Alex alternates. Sam wins on tiles, not a streak.
  const g = await startedGame([1980, 1990, 2000, 1950]);
  await round1(g, false, true);
  let mark = g.s.messages.length;
  let ps = (await g.s.next(phaseIs('place'), mark)).view.round;
  let pa = (await g.a.next(phaseIs('place'), mark)).view.round;
  await g.post('place', { gap: rightGap(ps.tiles, 1990) }, g.sam.token);
  await g.post('place', { gap: wrongGap(pa.tiles, 1990) }, g.alex.token);
  await g.post('lock', {}, g.sam.token); await g.post('lock', {}, g.alex.token);
  mark = g.s.messages.length;
  ps = (await g.s.next(phaseIs('place'), mark)).view.round;
  pa = (await g.a.next(phaseIs('place'), mark)).view.round;
  assert.equal(ps.tiles.length, 2); // Sam: shown year, plus 1990 (round 1 was wrong)
  assert.equal(pa.tiles.length, 2); // Alex: shown year, plus 1980 (round 2 was wrong)
  assert.equal(JSON.stringify(g.a.messages).includes(JSON.stringify(ps.tiles)), false); // S3: Alex never sees Sam's timeline
  await g.post('place', { gap: rightGap(ps.tiles, 2000) }, g.sam.token);
  await g.post('place', { gap: wrongGap(pa.tiles, 2000) }, g.alex.token);
  await g.post('lock', {}, g.sam.token); await g.post('lock', {}, g.alex.token);
  const win = (await g.s.next(phaseIs('win'), mark)).view.round;
  assert.deepEqual(win.winners.map((w) => w.name), ['Sam']); // 2 tiles, though round 1 was wrong
  g.s.ws.close(); g.a.ws.close();
  await g.app.close();
});

test('S5: two winners in one round go to a tiebreaker; a wrong placement is out and the first right one wins', async () => {
  const g = await startedGame([1980, 1990, 1955, 1955]);
  await round1(g, true, true);
  let mark = g.a.messages.length;
  const place = (await g.a.next(phaseIs('place'), mark)).view.round;
  for (const p of [g.sam, g.alex]) {
    await g.post('place', { gap: rightGap(place.tiles, 1990) }, p.token);
    await g.post('lock', {}, p.token);
  }
  mark = g.a.messages.length;
  const tb = (await g.a.next(phaseIs('place', (r) => !!r.tiebreak), mark)).view.round;
  assert.equal(tb.tiles.length, 5); // S5: a random 5-tile timeline
  assert.equal(tb.tiebreak.inIt, true);
  assert.ok((await g.post('place', { gap: wrongGap(tb.tiles, 1955) }, g.alex.token)).ok);
  await g.post('lock', {}, g.alex.token);
  const out = await g.a.next(phaseIs('place', (r) => r.tiebreak && r.tiebreak.out), mark);
  assert.ok(out);
  assert.equal((await g.post('place', { gap: 0 }, g.alex.token)).reason, 'not_playing'); // out of this tiebreaker
  await g.post('place', { gap: rightGap(tb.tiles, 1955) }, g.sam.token);
  await g.post('lock', {}, g.sam.token);
  const rev = (await g.a.next(phaseIs('reveal', (r) => r.stage === 'tiebreak'), mark)).view.round;
  assert.equal(rev.tiebreak.winner.name, 'Sam');
  const win = (await g.a.next(phaseIs('win'), mark)).view.round;
  assert.deepEqual(win.winners.map((w) => w.name), ['Sam']);
  g.s.ws.close(); g.a.ws.close();
  await g.app.close();
});
