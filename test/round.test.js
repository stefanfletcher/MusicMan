// round.test.js - round 1 rules (R5, R8, S1, S9).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../server/round');

test('R5: the prompt year is never the song year and stays in range', () => {
  for (let i = 0; i < 2000; i++) {
    const song = 1920 + (i % 107);
    const y = R.promptYear(song);
    assert.notEqual(y, song);
    assert.ok(y >= 1920 && y <= 2026);
  }
});

test('R8: prompt 1985, song 1979 - Before is right, After is wrong, no answer is wrong', () => {
  assert.equal(R.stage1Correct('before', 1979, 1985), true);
  assert.equal(R.stage1Correct('after', 1979, 1985), false);
  assert.equal(R.stage1Correct(undefined, 1979, 1985), false);
});

test('S1: right adds to streak and total, wrong resets the streak only', () => {
  assert.deepEqual(R.applyResult({ streak: 4, correct: 6 }, true), { streak: 5, correct: 7 });
  assert.deepEqual(R.applyResult({ streak: 4, correct: 6 }, false), { streak: 0, correct: 6 });
});

test('S9: the leader has the most tiles, then the top streak, and ties are shown together', () => {
  const ps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(R.leaders(ps, { a: { streak: 2, correct: 5 }, b: { streak: 3, correct: 5 }, c: { streak: 1, correct: 4 } }).players.map((p) => p.id), ['b']);
  assert.deepEqual(R.leaders(ps, { a: { streak: 1, correct: 1 }, b: { streak: 1, correct: 1 }, c: { streak: 0, correct: 0 } }).players.map((p) => p.id), ['a', 'b']);
});

test('T1, T8: tiles stay sorted with no duplicates', () => {
  assert.deepEqual(R.addTile([1979, 1985], 1962), [1962, 1979, 1985]);
  assert.deepEqual(R.addTile([1979, 1985], 1985), [1979, 1985]);
});

test('T7: tiles 2004 and 2019, song from 2020 - between is wrong, after 2019 is right', () => {
  const tiles = [2004, 2019];
  assert.equal(R.placementCorrect(tiles, 1, 2020), false);
  assert.equal(R.placementCorrect(tiles, 2, 2020), true);
  assert.equal(R.placementCorrect(tiles, 0, 1920), true);   // outer gap runs to 1920
  assert.equal(R.placementCorrect(tiles, 2, 2026), true);   // and to 2026
});

test('T7: a year equal to a tile counts on either side', () => {
  assert.equal(R.placementCorrect([1979, 1985], 0, 1979), true);
  assert.equal(R.placementCorrect([1979, 1985], 1, 1979), true);
  assert.equal(R.placementCorrect([1979, 1985], 2, 1979), false);
});

test('T6: no placement, or a gap that does not exist, is wrong', () => {
  assert.equal(R.placementCorrect([1979, 1985], undefined, 1980), false);
  assert.equal(R.placementCorrect([1979, 1985], 3, 1980), false);
  assert.equal(R.placementCorrect([1979, 1985], -1, 1980), false);
});

test('S4, S5: winners are everyone with the target number of tiles, whatever their streak', () => {
  const ps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const sc = { a: { streak: 0, correct: 10 }, b: { streak: 9, correct: 9 }, c: { streak: 3, correct: 11 } };
  assert.deepEqual(R.winners(ps, sc).map((p) => p.id), ['a', 'c']);
});

test('S5: a tiebreaker timeline has 5 different sorted years in range', () => {
  for (let i = 0; i < 200; i++) {
    const t = R.tiebreakTiles();
    assert.equal(t.length, 5);
    assert.deepEqual([...t].sort((a, b) => a - b), t);
    assert.ok(t[0] >= 1920 && t[4] <= 2026);
  }
});
