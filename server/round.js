// round.js - round rules (R4 to R9, T1 to T8, S1 to S9). Pure functions, no timers or network.

const YEAR_MIN = 1920;
const YEAR_MAX = 2026;

// Phase lengths in milliseconds (R2, R7, T6, S6, S9).
const TIMES = { listening: 15000, answer: 15000, place: 25000, reveal: 8000, leader: 5000 };
const TARGET = 10; // S4: first to 10 correct tiles on their own timeline wins

// R4, R5: a prompt year in range, never the song's year.
// Proposed: 70% of rounds within 15 years of the song's year, 30% anywhere in range.
function promptYear(songYear, rand = Math.random) {
  for (;;) {
    const near = rand() < 0.7;
    const lo = near ? Math.max(YEAR_MIN, songYear - 15) : YEAR_MIN;
    const hi = near ? Math.min(YEAR_MAX, songYear + 15) : YEAR_MAX;
    const y = lo + Math.floor(rand() * (hi - lo + 1));
    if (y !== songYear) return y;
  }
}

// R8: Before is right when the song is older than the prompt year, After when newer.
function stage1Correct(choice, songYear, prompt) {
  if (choice === 'before') return songYear < prompt;
  if (choice === 'after') return songYear > prompt;
  return false; // R7: no answer counts as wrong
}

// S1: right adds 1 to streak and total, wrong resets the streak.
function applyResult(score, right) {
  return right ? { streak: score.streak + 1, correct: score.correct + 1 } : { streak: 0, correct: score.correct };
}

// S9: most correct tiles, then highest streak. Ties are shown together.
function leaders(players, scores) {
  let best = [];
  let key = null;
  for (const p of players) {
    const s = scores[p.id] || { streak: 0, correct: 0 };
    const k = [s.correct, s.streak];
    if (!key || k[0] > key[0] || (k[0] === key[0] && k[1] > key[1])) { best = [p]; key = k; }
    else if (k[0] === key[0] && k[1] === key[1]) best.push(p);
  }
  return { players: best, tiles: key ? key[0] : 0, streak: key ? key[1] : 0 };
}

// T1, T8: add a revealed year to the shared timeline, sorted, without duplicates.
function addTile(tiles, year) {
  return [...new Set([...tiles, year])].sort((a, b) => a - b);
}

// T3: gap i sits between tiles[i - 1] and tiles[i]. Gap 0 runs from 1920, the last gap to 2026.
function gapBounds(tiles, gap) {
  return { lo: gap === 0 ? YEAR_MIN : tiles[gap - 1], hi: gap === tiles.length ? YEAR_MAX : tiles[gap] };
}

function validGap(tiles, gap) {
  return Number.isInteger(gap) && gap >= 0 && gap <= tiles.length;
}

// T7: right when the song's year falls inside the gap. A year equal to a tile counts on either side.
function placementCorrect(tiles, gap, songYear) {
  if (!validGap(tiles, gap)) return false; // T6: not placed counts as wrong
  const { lo, hi } = gapBounds(tiles, gap);
  return songYear >= lo && songYear <= hi;
}

// S4, S5: everyone with the target number of correct tiles on their timeline.
function winners(players, scores, target = TARGET) {
  return players.filter((p) => (scores[p.id] || { correct: 0 }).correct >= target);
}

// S5: a random timeline of 5 different years for a tiebreaker.
function tiebreakTiles(rand = Math.random) {
  const years = new Set();
  while (years.size < 5) years.add(YEAR_MIN + Math.floor(rand() * (YEAR_MAX - YEAR_MIN + 1)));
  return [...years].sort((a, b) => a - b);
}

module.exports = {
  TIMES, TARGET, YEAR_MIN, YEAR_MAX,
  promptYear, stage1Correct, applyResult, leaders,
  addTile, gapBounds, validGap, placementCorrect, winners, tiebreakTiles,
};
