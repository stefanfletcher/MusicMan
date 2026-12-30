// I Am the Music Man: step 3 playlist generator spike (covers M2, M3, M4, M8, X8)
//
// Draws random years (about 10% from 1920-1949, 90% from 1950-2026), asks Claude
// for well-known UK or US songs from those years, finds each on Spotify, and
// checks the original year on MusicBrainz. Small batches run side by side so the
// first 10 tracks (enough to start, M8) arrive quickly; building then carries on
// as it would during play. Writes playlist.json and prints a report.
//
// Needs Node 18 or later. No packages. Run in PowerShell:
//   $env:SPOTIFY_CLIENT_ID="..."; $env:SPOTIFY_CLIENT_SECRET="..."; $env:ANTHROPIC_API_KEY="..."; node playlist-spike.js
// Optional: $env:COUNT="20"  (default 50, the full playlist in M8)
//           $env:CLAUDE_MODEL="claude-sonnet-5-5"  (default claude-haiku-5-5)
//
// Spike only: playlist.json holds titles and artists so you can check the
// results. In the game these stay on the server and never reach a phone (R3, N2).

const fs = require('fs');

const {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  ANTHROPIC_API_KEY,
} = process.env;
const COUNT = Number(process.env.COUNT || 50);   // M8: full playlist
const START_AT = 10;                             // M8: game can start once this many are verified (proposed)
const BUFFER = 5;                                // M8: tracks to keep ready ahead of play (proposed)
const ROUND_SECONDS = 50;                        // brief: one round takes about 50 s
const BATCH_YEARS = 5;                           // Proposed: small batches so results arrive sooner
const PARALLEL = 2;                              // Proposed: AI calls running at once
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5'; // Proposed default after first run
const MARKET = 'GB'; // only keep tracks playable for a UK host
const YEAR_MIN = 1920;
const YEAR_MAX = 2026;
const CANDIDATES_PER_YEAR = 3; // Proposed: spares, so one AI call covers failures
const MAX_CALLS = Math.ceil(COUNT / BATCH_YEARS) * 3; // give up after this many AI calls
const CONTACT = 'IAmTheMusicMan-spike/0.1 ( private household game spike )'; // MusicBrainz asks for contact details

const missing = ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'ANTHROPIC_API_KEY'].filter((k) => !process.env[k]);
if (missing.length) {
  console.error('Missing: ' + missing.join(', '));
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// M4: about 10% of slots from 1920-1949, the rest from 1950-2026, each year equally likely within its band.
const OLD_SHARE = 0.1;
const OLD_MAX = 1949;
const between = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const randomYear = () => (Math.random() < OLD_SHARE ? between(YEAR_MIN, OLD_MAX) : between(OLD_MAX + 1, YEAR_MAX));

// Lowercase, strip accents, "feat." parts, brackets and " - Remastered 2011" style suffixes.
function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/\bfeat\.?.*$|\bft\.?.*$/, '')
    .replace(/&/g, 'and')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
const sameish = (a, b) => {
  const x = norm(a), y = norm(b);
  return x && y && (x === y || x.startsWith(y) || y.startsWith(x));
};
// Checked only against the bracket or " - ..." suffix, so "Live and Let Die" is kept.
const BAD_VERSION = /\b(live|remix|karaoke|instrumental|cover|re-?recorded|acoustic|demo|mix|spoken)\b/i;
// A dated tag that is not a remaster ("1954 Version") marks a later re-recording, not the original.
const datedVersion = (tag) => /\b(19|20)\d\d\b/.test(tag) && !/remaster/i.test(tag);
const versionTag = (name) => (String(name).match(/\(.*?\)|\[.*?\]|\s-\s.*$/g) || []).join(' ');

// ---- Claude: pick songs for a batch of years (M4, X8) ----
async function askClaude(years, avoid) {
  const prompt = `For each year below, suggest ${CANDIDATES_PER_YEAR} different songs for a music-year guessing game.

Rules for every song:
- Released in that exact year (the original first release of that recording, not a reissue or remaster).
- By a UK or US artist.
- Very well known to a general UK audience.
- The first 10 seconds have clearly audible, recognisable music: no long silence, fade-in or spoken intro.
- The original studio recording, not a live version, remix or re-recording.
- Not one of these already chosen: ${avoid.length ? avoid.join('; ') : 'none'}.

Years: ${years.join(', ')}

Reply with only a JSON array, no other text, in this shape:
[{"year": 1985, "songs": [{"title": "...", "artist": "...", "year": 1985}]}]`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error('Claude API ' + res.status + ': ' + JSON.stringify(body));
  const text = body.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
  const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  return JSON.parse(json);
}

// ---- Spotify: find the track (app-only token, no host needed) ----
let spotifyToken = null;
async function spotify(path) {
  if (!spotifyToken || Date.now() > spotifyToken.expiresAt) {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: 'Basic ' + Buffer.from(SPOTIFY_CLIENT_ID + ':' + SPOTIFY_CLIENT_SECRET).toString('base64'),
      },
      body: 'grant_type=client_credentials',
    });
    const j = await res.json();
    if (!res.ok) throw new Error('Spotify token ' + res.status + ': ' + JSON.stringify(j));
    spotifyToken = { value: j.access_token, expiresAt: Date.now() + (j.expires_in - 60) * 1000 };
  }
  const res = await fetch('https://api.spotify.com/v1' + path, {
    headers: { Authorization: 'Bearer ' + spotifyToken.value },
  });
  if (res.status === 429) {
    await sleep(Number(res.headers.get('retry-after') || 2) * 1000);
    return spotify(path);
  }
  const text = await res.text();
  if (!res.ok) throw new Error('Spotify ' + res.status + ' ' + path + ': ' + text);
  return JSON.parse(text);
}

async function findOnSpotify(song) {
  // Search on the main artist only: "Robin Thicke ft. T.I. & Pharrell" finds nothing.
  // Split only on "ft."/"feat." so band names like "Simon & Garfunkel" stay whole.
  const mainArtist = String(song.artist).split(/\s+(?:ft\.?|feat\.?|featuring)\s+/i)[0].trim();
  const q = `track:${song.title} artist:${mainArtist}`;
  const r = await spotify(`/search?type=track&limit=10&market=${MARKET}&q=${encodeURIComponent(q)}`);
  const items = (r.tracks && r.tracks.items) || [];
  const ok = items.filter(
    (t) =>
      t.is_playable !== false &&
      sameish(t.name, song.title) &&
      t.artists.some((a) => sameish(a.name, song.artist)) &&
      !BAD_VERSION.test(versionTag(t.name)) &&
      !datedVersion(versionTag(t.name)),
  );
  if (!ok.length) return null;
  // Prefer the oldest album date, which is most often the original rather than a compilation.
  ok.sort((a, b) => String(a.album.release_date).localeCompare(String(b.album.release_date)));
  const t = ok[0];
  return {
    uri: t.uri,
    isrc: t.external_ids && t.external_ids.isrc,
    spotifyTitle: t.name,
    spotifyArtist: t.artists.map((a) => a.name).join(', '),
    spotifyAlbumYear: Number(String(t.album.release_date).slice(0, 4)) || null,
  };
}

// ---- MusicBrainz: second source for the year (M3). About 1 request a second. ----
let lastMb = 0;
async function musicbrainz(query) {
  const wait = lastMb + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastMb = Date.now();
  const url = 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=25&query=' + encodeURIComponent(query);
  const res = await fetch(url, { headers: { 'User-Agent': CONTACT, Accept: 'application/json' } });
  if (res.status === 503) {
    await sleep(2000);
    return musicbrainz(query);
  }
  if (!res.ok) throw new Error('MusicBrainz ' + res.status);
  return (await res.json()).recordings || [];
}

const phrase = (s) => '"' + String(s).replace(/["\\]/g, ' ') + '"';
const yearOf = (r) => Number(String(r['first-release-date'] || '').slice(0, 4)) || null;

async function verifyYear(song, found) {
  // 1. The exact recording Spotify will play, by ISRC.
  if (found.isrc) {
    const recs = await musicbrainz('isrc:' + found.isrc);
    const years = recs.map(yearOf).filter(Boolean);
    if (years.length) return { year: Math.min(...years), how: 'isrc' };
  }
  // 2. Fallback: earliest matching recording by title and artist.
  const recs = await musicbrainz(`recording:${phrase(song.title)} AND artist:${phrase(song.artist)} AND video:false`);
  const years = recs
    .filter((r) => (r.score || 0) >= 90 && sameish(r.title, song.title))
    .filter((r) => (r['artist-credit'] || []).some((c) => sameish(c.name || (c.artist && c.artist.name), song.artist)))
    .map(yearOf)
    .filter(Boolean);
  if (years.length) return { year: Math.min(...years), how: 'title' };
  return null;
}

// ---- Main ----
(async () => {
  const t0 = Date.now();
  const secs = (t = Date.now()) => ((t - t0) / 1000).toFixed(0);
  const playlist = [];
  const rejected = [];
  const seenUris = new Set();
  const seenSongs = new Set();
  const addedAt = []; // seconds since start at which each track was verified
  let calls = 0;
  let fatal = null;
  let offByOne = 0;
  // M4: a slot that fails is redrawn in the same band, so failed old songs do not
  // quietly push the share before 1950 towards zero. Old redraws are capped so a
  // run of unverifiable old songs cannot stall the playlist (Proposed).
  const redraw = [];
  const OLD_REDRAW_CAP = 12;
  let oldRedraws = 0;
  const yearFor = (band) => (band === 'old' ? between(YEAR_MIN, OLD_MAX) : between(OLD_MAX + 1, YEAR_MAX));

  async function processSlot(slot) {
    for (const song of slot.songs || []) {
      if (playlist.length >= COUNT) return true;
      const key = norm(song.title) + '|' + norm(song.artist);
      if (seenSongs.has(key)) continue;
      seenSongs.add(key);
      const label = `${song.artist} - ${song.title} (AI says ${song.year})`;
      try {
        const found = await findOnSpotify(song);
        if (!found) { rejected.push({ label, reason: 'not found on Spotify' }); continue; }
        if (seenUris.has(found.uri)) { rejected.push({ label, reason: 'duplicate track' }); continue; }
        const mb = await verifyYear(song, found);
        if (!mb) { rejected.push({ label, reason: 'not found on MusicBrainz' }); continue; }
        // Proposed rule: accept when Claude and MusicBrainz agree on the exact year.
        // Also accept when they are 1 year apart and Spotify's album year matches
        // MusicBrainz (album versus single, e.g. Billie Jean 1982); the MusicBrainz year is used.
        const aiYear = Number(song.year);
        let how = mb.how;
        if (mb.year !== aiYear) {
          if (Math.abs(mb.year - aiYear) === 1 && found.spotifyAlbumYear === mb.year) {
            how += '+spotify';
            offByOne++;
          } else {
            rejected.push({ label, reason: `year mismatch: MusicBrainz ${mb.year} (${mb.how}), Spotify album ${found.spotifyAlbumYear}` });
            continue;
          }
        }
        if (playlist.length >= COUNT || seenUris.has(found.uri)) return true;
        seenUris.add(found.uri);
        playlist.push({
          uri: found.uri,                        // M2
          year: mb.year,                         // M2, M3: verified original year
          decade: Math.floor(mb.year / 10) * 10, // M2
          // Spike only, for checking. Never sent to phones in the game.
          title: found.spotifyTitle,
          artist: found.spotifyArtist,
          slotYear: slot.year,
          verifiedBy: how,
        });
        addedAt.push((Date.now() - t0) / 1000);
        console.log(`  ${String(playlist.length).padStart(2)}  ${secs()} s  ${mb.year}  ${found.spotifyArtist} - ${found.spotifyTitle}`);
        if (playlist.length === START_AT) console.log(`\n  >>> ${START_AT} verified after ${secs()} s: the host could start now (M8)\n`);
        return true;
      } catch (e) {
        rejected.push({ label, reason: 'error: ' + e.message });
        if (/Spotify (token )?40[13]|Claude API/.test(e.message)) throw e; // credentials or billing: stop
      }
    }
    return false;
  }

  async function worker(id) {
    while (!fatal && playlist.length < COUNT && calls < MAX_CALLS) {
      calls++;
      const years = Array.from({ length: BATCH_YEARS }, () => (redraw.length ? yearFor(redraw.shift()) : randomYear()));
      const tAi = Date.now();
      let answer;
      try {
        answer = await askClaude(years, [...seenSongs].slice(-80));
      } catch (e) {
        fatal = e;
        return;
      }
      console.log(`  [worker ${id}] Claude answered ${years.join(', ')} in ${((Date.now() - tAi) / 1000).toFixed(1)} s`);
      for (const slot of answer) {
        if (fatal || playlist.length >= COUNT) return;
        try {
          const ok = await processSlot(slot);
          if (!ok) {
            let band = Number(slot.year) <= OLD_MAX ? 'old' : 'new';
            if (band === 'old' && ++oldRedraws > OLD_REDRAW_CAP) band = 'new';
            redraw.push(band);
            console.log(`  --  no verified song for ${slot.year}, will redraw a ${band === 'old' ? '1920-1949' : '1950-2026'} year`);
          }
        } catch (e) {
          fatal = e;
          return;
        }
      }
    }
  }

  console.log(`Building ${COUNT} tracks with ${MODEL}, ${PARALLEL} AI calls at a time, ${BATCH_YEARS} years per call...\n`);
  await Promise.all(Array.from({ length: PARALLEL }, (_, i) => worker(i + 1)));
  if (fatal) throw fatal;

  playlist.sort((a, b) => a.year - b.year);
  fs.writeFileSync('playlist.json', JSON.stringify(playlist, null, 2));

  const reasons = {};
  for (const r of rejected) {
    const k = r.reason.split(':')[0];
    reasons[k] = (reasons[k] || 0) + 1;
  }
  const decades = {};
  for (const p of playlist) decades[p.decade] = (decades[p.decade] || 0) + 1;
  const old = playlist.filter((p) => p.year <= OLD_MAX).length;

  // Would play ever have to wait? Game starts when START_AT tracks exist; round n
  // (from 1) needs track n, and rounds start every ROUND_SECONDS after the start.
  const startAt = addedAt[START_AT - 1];
  let waits = 0;
  let worstLead = Infinity;
  if (startAt !== undefined) {
    for (let n = START_AT + 1; n <= addedAt.length; n++) {
      const neededBy = startAt + (n - 1 - BUFFER) * ROUND_SECONDS; // track must exist BUFFER rounds early
      const lead = neededBy - addedAt[n - 1];
      worstLead = Math.min(worstLead, lead);
      if (lead < 0) waits++;
    }
  }

  console.log('\n===== Report =====');
  console.log(`Model: ${MODEL}`);
  console.log(`Verified tracks: ${playlist.length} of ${COUNT} wanted, using ${calls} AI calls`);
  console.log(`Time to ${START_AT} (game can start): ${startAt !== undefined ? startAt.toFixed(0) + ' s' : 'not reached'}`);
  console.log(`Time to all ${playlist.length}: ${secs()} s`);
  if (startAt !== undefined) {
    console.log(`Rounds where the ${BUFFER}-song buffer would run short at ${ROUND_SECONDS} s a round: ${waits}` +
      (isFinite(worstLead) ? ` (closest margin ${worstLead.toFixed(0)} s)` : ''));
  }
  console.log(`Before 1950: ${old} of ${playlist.length} (target about 10%), after ${oldRedraws} old-year redraw(s)`);
  console.log(`Accepted by the 1-year rule (MusicBrainz and Spotify agree): ${offByOne}`);
  console.log(`Rejected: ${rejected.length}`, reasons);
  console.log('By decade:', decades);
  console.log('\nRejections:');
  for (const r of rejected) console.log('  ' + r.label + '  ->  ' + r.reason);
  console.log('\nSaved playlist.json');
})().catch((e) => {
  console.error('\nStopped: ' + e.message);
  process.exit(1);
});
