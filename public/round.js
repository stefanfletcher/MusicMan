// round.js (browser) - round screens shared by the phone and the laptop music screen.
// r is the round part of the view; it never holds the song's year before the reveal (N2).

// R1: the rules screen. Its words match the Player Instructions.
const RULES = [
  { head: 'Listen closely', text: 'A mystery song plays for 15 seconds. No title, no artist: just your ears.' },
  { head: 'Before or after?', text: 'In round 1 you see a year. Was the song released before it or after it? That year starts your timeline.' },
  { head: 'Build your timeline', text: 'From round 2, drag each song between the years on your own timeline. Get it right and it stays.' },
  { head: 'First to 10 tiles wins', text: 'Every song you place right adds a tile to your timeline. A wrong one is left off. The first to 10 tiles wins.' },
];
const RULES_EXTRA = 'The song and artist are revealed after every round. Look out for Pip the frog: he loves a chat, but he never knows the answer.';

// S3: each player's result this round, streak and correct tiles. Never anyone's answer.
function boardHtml(r, youId, final = false) {
  return `<ul class="board">
    <li class="head"><span>Player</span><span>${final ? '' : 'Round'}</span><span>Streak</span><span>Tiles</span></li>
    ${r.board.map((p) => `<li class="${p.id === youId ? 'you' : ''}">
      <span class="name">${esc(p.emoji)} ${esc(p.name)}${p.id === youId ? ' (you)' : ''}</span>
      <span class="res" style="color:${p.right ? 'var(--cyan)' : 'var(--orange)'};font-weight:600">${final ? '' : p.right ? '&#10003; Right' : '&#10007; Wrong'}</span>
      <span>${p.streak}</span><span class="muted">${p.correct}</span></li>`).join('')}
  </ul>`;
}

// S3: the song and artist, just below the revealed year.
function songLine(r, laptop = false) {
  if (!r.songTitle) return '';
  return `<span class="song-line"${laptop ? ' style="font-size:clamp(24px,2.2vw,44px)"' : ''}>${esc(r.songTitle)}${r.songArtist ? ` <span class="muted">· ${esc(r.songArtist)}</span>` : ''}</span>`;
}

// laptop: true for the music screen (bigger, nobody's own answer).
function roundHtml(r, { youId = null, isHost = false, laptop = false } = {}) {
  const ringSize = laptop ? 96 : 56;
  // Proposed: no round titles at the top. Only the ring, plus a Tiebreaker label during a tiebreaker.
  const top = () => `<div class="topbar">${r.tiebreak ? `<span class="round-title"${laptop ? ' style="font-size:32px"' : ''}>Tiebreaker</span>` : ''}${r.total ? ring(r.endsAt, r.total, ringSize) : ''}</div>`;
  const title = (t) => (laptop ? `<h2 class="display" style="font-size:clamp(36px,3vw,64px)">${esc(t)}</h2>` : '');

  if (r.phase === 'rules') {
    const cards = RULES.map((x, i) => `<li class="rule rule-${i + 1}">
        <span class="rule-num" aria-hidden="true">${i + 1}</span>
        <span><b class="rule-head">${esc(x.head)}</b><span class="rule-text">${esc(x.text)}</span></span></li>`).join('');
    const count = `${r.gotItCount} of ${r.players} ready`;
    const foot = laptop
      ? `<p class="muted" style="font-size:24px;margin:0">Tap Got it on your phones · ${count}</p>`
      : `<div class="bottom">
          <button class="btn" id="gotit" type="button" ${r.gotIt ? 'disabled' : ''}>${r.gotIt ? `You're in · ${count}` : "Got it, let's play"}</button>
          ${isHost && r.gotIt && r.gotItCount < r.players ? '<button class="btn ghost" id="rulesdone" type="button">Start without waiting</button>' : ''}
        </div>`;
    return `<div class="rules-top"><span class="rules-kicker">Before the first song</span>
        <h2 class="title rules-title"><span>How to play</span></h2></div>
      <ol class="rules${laptop ? ' big' : ''}">${cards}</ol>
      <p class="rules-extra">${esc(RULES_EXTRA)}</p>
      ${foot}`;
  }
  if (r.phase === 'finding') {
    return `${top()}<p class="center muted" style="font-size:${laptop ? 28 : 18}px">Finding the next song...</p>`;
  }
  if (r.phase === 'listening') {
    return `${top()}
      <div class="listen-mid">
      ${title('Listen')}
      ${r.tiebreak ? `<p class="center tb-line">${tbNames(r)} are playing for the win.</p>` : ''}
      <div class="eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
      <p class="center muted" style="font-size:${laptop ? 26 : 18}px">${r.endsAt ? 'Listen to the first 15 seconds' : 'Starting the song...'}</p>
      </div>`;
  }
  if (r.phase === 'answer') {
    if (laptop) {
      return `${top()}
        <div class="big-year">${r.prompt}</div>
        <p class="muted" style="font-size:28px">Answer on your phones · ${r.answered} of ${r.players} locked in</p>`;
    }
    const pick = r.myAnswer;
    return `${top()}
      <p class="center muted" style="margin:0">Was the song released before or after</p>
      <div class="big-year">${r.prompt}</div>
      <div class="choice">
        <button type="button" data-choice="before" class="${pick === 'before' ? 'picked' : ''}" ${pick ? 'disabled' : ''}>Before</button>
        <button type="button" data-choice="after" class="${pick === 'after' ? 'picked' : ''}" ${pick ? 'disabled' : ''}>After</button>
      </div>
      <p class="center muted" style="margin:0">${pick ? 'Locked in. Waiting for the others.' : 'Your answer locks when you tap.'}</p>`;
  }
  if (r.phase === 'place') return laptop ? placeLaptop(r, top) : placePhone(r, top);
  if (r.phase === 'reveal') return revealHtml(r, { youId, isHost, laptop, top });
  if (r.phase === 'leader') {
    const names = r.leaders.map((p) => `${esc(p.emoji)} ${esc(p.name)}`).join(' &amp; ');
    const togo = Math.max(0, r.target - r.leadTiles);
    return `${top()}
      <div class="center" style="display:flex;flex-direction:column;gap:12px;margin-top:${laptop ? 40 : 24}px">
        <span class="muted" style="text-transform:uppercase;letter-spacing:0.2em">In the lead</span>
        <span class="display" style="font-size:${laptop ? 'clamp(64px,8vw,140px)' : '44px'};font-weight:700">${names}</span>
        <span style="font-size:${laptop ? 32 : 20}px"><b style="color:var(--amber)">${r.leadTiles}</b> of ${r.target} tiles · ${togo} to go</span>
      </div>
      ${r.tiles ? `<p class="muted center" style="margin:${laptop ? '24px 0 0' : '16px 0 0'};font-size:${laptop ? 22 : 14}px">Every year played so far</p>${tilesRow(r.tiles, r.newTile)}` : ''}`;
  }
  if (r.phase === 'win') return winHtml(r, { youId, isHost, laptop });
  return '';
}

function tbNames(r) {
  return r.tiebreak.players.map((p) => `<b>${esc(p.emoji)} ${esc(p.name)}</b>`).join(' and ');
}

// D4: the gap the song was just dropped into pops once. Set by the phone page.
let justDropped = null;

// T3: gap labels, so the tap-to-place zones make sense read aloud as well as seen (N5).
function gapLabel(tiles, i) {
  if (i === 0) return `Before ${tiles[0]}`;
  if (i === tiles.length) return `After ${tiles[tiles.length - 1]}`;
  return `Between ${tiles[i - 1]} and ${tiles[i]}`;
}

// T1, T3, T4, T5: your own timeline. Drag the song between two years and the tiles make room,
// or tap the space between two years. It can move until Lock in.
function placePhone(r, top) {
  const watching = !r.canPlace;
  const rows = [];
  for (let i = 0; i <= r.tiles.length; i++) {
    if (watching) { /* read only */ }
    else if (r.myGap === i) {
      rows.push(`<li><button type="button" class="song-tile${r.myLocked ? ' locked' : ''}${justDropped === i ? ' dropped' : ''}" data-gap="${i}" ${r.myLocked ? 'disabled' : ''}
        aria-label="Your song, ${gapLabel(r.tiles, i).toLowerCase()}">${r.myLocked ? 'Locked in' : '<span class="grip" aria-hidden="true"></span>Your song'}</button></li>`);
    } else {
      rows.push(`<li class="slot"><button type="button" data-gap="${i}" ${r.myLocked ? 'disabled' : ''} aria-label="Place the song ${gapLabel(r.tiles, i).toLowerCase()}"></button></li>`);
    }
    if (i < r.tiles.length) rows.push(`<li class="tile">${r.tiles[i]}</li>`);
  }
  let intro;
  if (r.tiebreak && !r.tiebreak.inIt) intro = `<div class="hint">Tiebreaker! ${tbNames(r)} are playing for the win. Watch the laptop.</div>`;
  else if (r.tiebreak && r.tiebreak.out) intro = '<div class="hint">Not this time. Waiting to see if anyone else gets it.</div>';
  else intro = `<div class="hint"><span class="grip" aria-hidden="true"></span><span>${r.tiebreak ? 'Tiebreaker timeline. ' : 'Your timeline. '}Drag the song between two years, or tap the space between them. You can move it until you lock in.</span></div>
    ${r.myGap === null && !r.myLocked ? '<div class="song-chip" id="chip" role="button" tabindex="0" aria-label="Your song. Drag it between two years.">Song</div>' : ''}`;
  let foot = '';
  if (!watching) {
    if (r.myLocked) foot = `<div class="locked-badge">Locked in · ${r.tiebreak ? 'waiting for the result' : `${r.locked} of ${r.players} locked in`}</div>`;
    else if (r.myGap !== null) foot = '<button class="btn" id="lockin" type="button">Lock in</button>';
    else foot = '<p class="center muted" style="margin:0;font-size:14px">Place the song, then lock in. If time runs out, a placed song locks by itself.</p>';
  }
  return `<div class="topbar sticky">${r.tiebreak ? '<span class="round-title">Tiebreaker</span>' : ''}${r.total ? ring(r.endsAt, r.total, 56) : ''}</div>
    ${r.me && !r.tiebreak ? `<span class="muted" style="font-size:15px">Your tiles: <b style="color:var(--text)">${r.me.correct}</b> of ${r.target}</span>` : ''}
    ${intro}
    <ol class="timeline mine${watching ? ' watching' : ''}">${rows.join('')}</ol>
    ${foot ? `<div class="bottom sticky-bottom">${foot}</div>` : ''}`;
}

// T2: the shared timeline on the music screen. Nobody's placement is shown (S3).
function tilesRow(tiles, newTile) {
  return `<ol class="tiles-row">${tiles.map((t) => `<li class="${t === newTile ? 'new' : ''}">${t}</li>`).join('')}</ol>`;
}

function placeLaptop(r, top) {
  return `${top()}
    <h2 class="display" style="font-size:clamp(36px,3vw,64px)">${r.tiebreak ? `${tbNames(r)}: first right placement wins` : 'Where does it fit on your timeline?'}</h2>
    ${r.tiebreak ? '' : '<p class="muted" style="font-size:22px;margin:0">Every year played so far</p>'}
    ${tilesRow(r.tiles)}
    <p class="muted" style="font-size:28px;margin:0">Place it on your phones · ${r.locked} of ${r.players} locked in</p>`;
}

function revealHtml(r, { youId, isHost, laptop, top }) {
  let tbText = '';
  if (r.stage === 'tiebreak') {
    tbText = r.tiebreak.winner
      ? `${esc(r.tiebreak.winner.emoji)} ${esc(r.tiebreak.winner.name)} wins the tiebreaker!`
      : 'Nobody got it. Another tiebreaker coming up!';
    tbText = `<p class="center tb-line" style="${laptop ? 'font-size:clamp(28px,2.4vw,48px)' : 'font-size:22px'}">${tbText}</p>`;
  }
  const me = r.board.find((p) => p.id === youId);
  let mine = '';
  if (!laptop && me && (r.stage !== 'tiebreak' || r.tiebreak.inIt)) {
    const missed = r.stage === 1 ? !r.myAnswer : !r.placed;
    mine = `<div class="result ${r.myRight ? 'right' : 'wrong'}">
        <span style="font-weight:600">${r.myRight ? '&#10003; You were right' : missed ? '&#10007; No answer' : '&#10007; Not this time'}</span>
        <span class="big-year" style="font-size:72px">${r.songYear}</span>
        ${songLine(r)}
        <span class="muted">Your tiles: ${me.correct} of ${r.target} · streak: ${me.streak}</span>
      </div>
      ${r.myTiles ? `<p class="muted center" style="margin:0;font-size:14px">Your timeline</p>${tilesRow(r.myTiles, r.myRight ? r.songYear : null)}` : ''}`;
  } else if (!laptop) {
    mine = `<div class="result neutral"><span class="big-year" style="font-size:72px">${r.songYear}</span>${songLine(r)}</div>`;
  }
  const big = laptop
    ? `<div class="big-year">${r.songYear}</div>${songLine(r, true)}
       ${r.stage === 1 ? `<p class="muted" style="font-size:24px;margin:0">The year shown was ${r.prompt}</p>` : ''}
       ${r.stage !== 'tiebreak' ? tilesRow(r.tiles, r.newTile) : ''}`
    : '';
  const next = isHost && !laptop ? '<div class="bottom"><button class="btn" id="next" type="button">Next</button></div>' : '';
  return `${top()}${tbText}${big}${mine}${boardHtml(r, youId, r.stage === 'tiebreak')}${next}`;
}

// S8: the game stops on every device and the winner is congratulated.
function winHtml(r, { youId, isHost, laptop }) {
  const names = r.winners.map((p) => `${esc(p.emoji)} ${esc(p.name)}`).join(' &amp; ');
  const headline = !laptop && r.youWon ? 'You win!' : `${names} wins!`;
  const confetti = Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}vw;--d:${(i % 7) * 0.35}s;--c:var(${['--cyan', '--pink', '--violet', '--amber', '--orange'][i % 5]});--r:${(i * 53) % 360}deg"></i>`).join('');
  const foot = laptop ? '<p class="muted" style="font-size:24px;margin:0">The host can tap Play again on their phone.</p>'
    : isHost ? '<div class="bottom"><button class="btn pink" id="playagain" type="button">Play again</button></div>'
      : '<p class="center muted" style="margin:0">Waiting for the host to tap Play again.</p>';
  return `<div class="confetti" aria-hidden="true">${confetti}</div>
    <div class="win center">
      <span class="rules-kicker">${r.target} tiles</span>
      <h2 class="title win-title"><span>${headline}</span></h2>
      <p class="muted" style="margin:0;${laptop ? 'font-size:28px' : ''}">${!laptop && r.youWon ? 'Nobody knows their music like you.' : 'Congratulations! What a run.'}</p>
    </div>
    ${boardHtml({ board: r.board.map((p) => ({ ...p, right: null })) }, youId, true)}
    ${foot}`;
}
