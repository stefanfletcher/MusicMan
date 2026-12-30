// frog.test.js - run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../server/frog');

test('D15: Pip shows in about half of rounds, between 3 s and 18 s', () => {
  let shown = 0;
  for (let i = 0; i < 2000; i++) {
    const plan = F.planRound();
    if (!plan) continue;
    shown++;
    assert.ok(plan.atMs >= 3000 && plan.atMs + plan.showMs <= 21000);
  }
  assert.ok(shown > 850 && shown < 1150);
});

test('D15: never the same line twice in a row', () => {
  let last;
  for (let i = 0; i < 500; i++) {
    const line = F.pickLine(last);
    assert.notEqual(line, last);
    last = line;
  }
});

test('N2: Pip takes no song or answer data', () => {
  assert.equal(F.planRound.length, 0);
  assert.equal(F.pickLine.length, 1);
});
