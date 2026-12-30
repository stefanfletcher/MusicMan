// playlist.test.js - the song builder (M3, M4, M8) with fake sources, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../server/playlist');

test('M4: about 10% of year draws fall before 1950 and about 30% from 2000 to 2009, all within 1920 to 2026', () => {
  // A fixed seed, so the 1,000-draw check never fails by chance.
  let seed = 12345;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ys = Array.from({ length: 1000 }, () => P.randomYear(rand));
  const old = ys.filter((y) => y < 1950).length;
  assert.ok(old >= 80 && old <= 120, `old share ${old}`);
  assert.ok(ys.every((y) => y >= 1920 && y <= 2026));
  const noughties = ys.filter((y) => y >= 2000 && y <= 2009).length;
  assert.ok(noughties >= 260 && noughties <= 340, `2000s share ${noughties}`);
  // And the real random source over many draws.
  const many = Array.from({ length: 100000 }, () => P.randomYear());
  const manyOld = many.filter((y) => y < 1950).length;
  const manyNoughties = many.filter((y) => y >= 2000 && y <= 2009).length;
  assert.ok(manyOld > 9000 && manyOld < 11000, `old share ${manyOld}`);
  assert.ok(manyNoughties > 28500 && manyNoughties < 31500, `2000s share ${manyNoughties}`);
  // Every year in range can still come up.
  assert.equal(new Set(many).size, 2026 - 1920 + 1);
});

test('M3: years are accepted on agreement, or one year apart when Spotify backs MusicBrainz', () => {
  assert.equal(P.acceptYear({ aiYear: 1985, mbYear: 1985, spotifyAlbumYear: 1990 }), 1985);
  assert.equal(P.acceptYear({ aiYear: 1983, mbYear: 1982, spotifyAlbumYear: 1982 }), 1982);
  assert.equal(P.acceptYear({ aiYear: 1983, mbYear: 1982, spotifyAlbumYear: 1999 }), null);
  assert.equal(P.acceptYear({ aiYear: 1980, mbYear: 1975, spotifyAlbumYear: 1975 }), null);
});

function fakeSources() {
  let n = 0;
  return {
    async askAi(years) {
      return years.map((y) => ({ year: y, songs: [{ title: 'Song ' + (++n), artist: 'Band', year: y }] }));
    },
    async findTrack(song) { return { uri: 'spotify:track:' + song.title.replace(/\D/g, ''), spotifyAlbumYear: song.year }; },
    async verifyYear(song) { return song.year; },
  };
}

test('M8: the builder fills to 10, tops up as songs are played, and never repeats a song', async () => {
  let changes = 0;
  const b = P.createBuilder({ sources: fakeSources(), onChange: () => changes++ });
  b.start();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(b.unplayed() >= P.KEEP_READY);
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    let s = b.take();
    while (!s) { await new Promise((r) => setTimeout(r, 5)); s = b.take(); }
    assert.ok(!seen.has(s.uri));
    seen.add(s.uri);
    assert.ok(s.year >= 1920 && s.year <= 2026);
  }
  assert.ok(changes > 40);
  b.stop();
});

test('M8: a bad key stops the builder and reports it once', async () => {
  let fatal = null;
  const sources = { ...fakeSources(), async askAi() { const e = new Error('ai_401'); e.fatal = true; throw e; } };
  const b = P.createBuilder({ sources, onFatal: (e) => { fatal = e; } });
  b.start();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fatal.message, 'ai_401');
  assert.equal(b.unplayed(), 0);
});
