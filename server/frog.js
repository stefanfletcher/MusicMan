// frog.js - Pip the frog, the timeline-round sidekick (D15, D16). Proposed.
// Runs on the phone. It is given nothing about the song or the answer, so its
// comments are random and can never hint at the right gap (N2).

const LINES = [
  'This is a tough one.',
  "I wouldn't place that there!",
  'I remember this when I was young.',
  'Ooh, brave choice.',
  'My nan used to dance to this.',
  "Are you sure? I'm not.",
  'Trust your gut. Mine says flies.',
  "Even I don't know this one.",
  'I was a tadpole when this came out.',
  'That gap looks cosy.',
  'Hop to it!',
  "Don't listen to me, I'm a frog.",
];

const CHANCE = 0.5;     // Pip appears in about half of timeline rounds
const SHOW_MS = 3000;   // and stays for 3 seconds
const EARLIEST_S = 3;   // not in the first 3 seconds of the 25
const LATEST_S = 18;    // and gone well before the last 5 (D13 warning)

// Decide once per round whether Pip appears and when. Takes no song data on purpose.
function planRound(rand = Math.random) {
  if (rand() >= CHANCE) return null;
  const atS = EARLIEST_S + Math.floor(rand() * (LATEST_S - EARLIEST_S + 1));
  return { atMs: atS * 1000, showMs: SHOW_MS };
}

// A random line, never the same as the last one shown on this phone.
function pickLine(previous, rand = Math.random) {
  const choices = LINES.filter(l => l !== previous);
  return choices[Math.floor(rand() * choices.length)];
}

// Shared with the phone: the server serves this same file to the browser as /frog.js.
if (typeof module !== 'undefined') module.exports = { LINES, CHANCE, SHOW_MS, planRound, pickLine };
else window.Frog = { LINES, CHANCE, SHOW_MS, planRound, pickLine };
