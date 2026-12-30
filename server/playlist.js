// playlist.js - the song builder (M2, M3, M4, M8, X8), moved in from spikes/playlist-spike.js.
//
// Starts when a game is created and keeps going for as long as the game runs, so
// there are always songs ready. Each song: a random year (about 10% before 1950, about 30% from 2000 to 2009),
// an AI pick for that year, found on Spotify, year checked on MusicBrainz.
//
// Song details (URI, title, artist, year) stay in this module and the round code.
// Nothing here is ever sent to a page, and nothing is logged, because the host
// plays too and may be looking at the laptop (L13, N2).

const YEAR_MIN = 1920;
const YEAR_MAX = 2026;
const OLD_MAX = 1949;
const OLD_SHARE = 0.1;      // M4
const NOUGHTIES = [2000, 2009];
const NOUGHTIES_SHARE = 0.3; // M4 (Proposed, 5 December 2026)
const KEEP_READY = 10;      // M8: 10 to start, then keep topping up (Proposed: aim for 10 unplayed, never below 5)
const BATCH_YEARS = 5;      // Proposed, from the step 3 spike
const PARALLEL = 2;         // Proposed, from the step 3 spike
const CANDIDATES_PER_YEAR = 3;
const MARKET = 'GB';
const CONTACT = 'IAmTheMusicMan/0.1 ( private household game )'; // MusicBrainz asks for contact details

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (lo, hi, rand = Math.random) => lo + Math.floor(rand() * (hi - lo + 1));

// M4: about 10% of slots from 1920 to 1949, about 30% from 2000 to 2009, and the rest
// from 1950 to 1999 or 2010 to 2026, each year equally likely within its band.
function bandOf(year) {
  if (year <= OLD_MAX) return 'old';
  if (year >= NOUGHTIES[0] && year <= NOUGHTIES[1]) return 'noughties';
  return 'new';
}
function yearInBand(band, rand = Math.random) {
  if (band === 'old') return between(YEAR_MIN, OLD_MAX, rand);
  if (band === 'noughties') return between(NOUGHTIES[0], NOUGHTIES[1], rand);
  const before = NOUGHTIES[0] - (OLD_MAX + 1);            // 1950 to 1999
  const after = YEAR_MAX - NOUGHTIES[1];                    // 2010 to 2026
  const i = between(0, before + after - 1, rand);
  return i < before ? OLD_MAX + 1 + i : NOUGHTIES[1] + 1 + (i - before);
}
function randomYear(rand = Math.random) {
  const r = rand();
  return yearInBand(r < OLD_SHARE ? 'old' : r < OLD_SHARE + NOUGHTIES_SHARE ? 'noughties' : 'new', rand);
}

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
function sameish(a, b) {
  const x = norm(a), y = norm(b);
  return !!(x && y && (x === y || x.startsWith(y) || y.startsWith(x)));
}
const BAD_VERSION = /\b(live|remix|karaoke|instrumental|cover|re-?recorded|acoustic|demo|mix|spoken)\b/i;
const datedVersion = (tag) => /\b(19|20)\d\d\b/.test(tag) && !/remaster/i.test(tag);
const versionTag = (name) => (String(name).match(/\(.*?\)|\[.*?\]|\s-\s.*$/g) || []).join(' ');

// M3 (Proposed rule from the spike): accept when the AI and MusicBrainz agree on the year,
// or are 1 year apart and Spotify's album year matches MusicBrainz. Returns the year to use, or null.
function acceptYear({ aiYear, mbYear, spotifyAlbumYear }) {
  if (mbYear === aiYear) return mbYear;
  if (Math.abs(mbYear - aiYear) === 1 && spotifyAlbumYear === mbYear) return mbYear;
  return null;
}

// ---- Real sources: Claude, Spotify (app token, no host needed), MusicBrainz ----
function realSources({ clientId, clientSecret, apiKey, model }) {
  async function askAi(years, avoid) {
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
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 8000, messages: [{ role: 'user', content: prompt }] }),
    });
    const body = await res.json();
    if (!res.ok) {
      const e = new Error('ai_' + res.status);
      e.fatal = res.status === 401 || res.status === 403 || res.status === 400;
      throw e;
    }
    const text = body.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
    return JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
  }

  let token = null;
  async function spotify(path) {
    if (!token || Date.now() > token.expiresAt) {
      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'),
        },
        body: 'grant_type=client_credentials',
      });
      const j = await res.json();
      if (!res.ok) { const e = new Error('spotify_token_' + res.status); e.fatal = true; throw e; }
      token = { value: j.access_token, expiresAt: Date.now() + (j.expires_in - 60) * 1000 };
    }
    const res = await fetch('https://api.spotify.com/v1' + path, { headers: { Authorization: 'Bearer ' + token.value } });
    if (res.status === 429) {
      await sleep(Number(res.headers.get('retry-after') || 2) * 1000);
      return spotify(path);
    }
    if (!res.ok) throw new Error('spotify_' + res.status);
    return res.json();
  }

  async function findTrack(song) {
    const mainArtist = String(song.artist).split(/\s+(?:ft\.?|feat\.?|featuring)\s+/i)[0].trim();
    const q = `track:${song.title} artist:${mainArtist}`;
    const r = await spotify(`/search?type=track&limit=10&market=${MARKET}&q=${encodeURIComponent(q)}`);
    const ok = ((r.tracks && r.tracks.items) || []).filter((t) =>
      t.is_playable !== false &&
      sameish(t.name, song.title) &&
      t.artists.some((a) => sameish(a.name, song.artist)) &&
      !BAD_VERSION.test(versionTag(t.name)) &&
      !datedVersion(versionTag(t.name)));
    if (!ok.length) return null;
    ok.sort((a, b) => String(a.album.release_date).localeCompare(String(b.album.release_date)));
    const t = ok[0];
    return { uri: t.uri, title: t.name, artist: t.artists.map((a) => a.name).join(', '), isrc: t.external_ids && t.external_ids.isrc, spotifyAlbumYear: Number(String(t.album.release_date).slice(0, 4)) || null };
  }

  let lastMb = 0;
  async function musicbrainz(query) {
    const wait = lastMb + 1100 - Date.now(); // about 1 request a second
    if (wait > 0) await sleep(wait);
    lastMb = Date.now();
    const res = await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=25&query=' + encodeURIComponent(query),
      { headers: { 'User-Agent': CONTACT, Accept: 'application/json' } });
    if (res.status === 503) { await sleep(2000); return musicbrainz(query); }
    if (!res.ok) throw new Error('musicbrainz_' + res.status);
    return (await res.json()).recordings || [];
  }
  const phrase = (s) => '"' + String(s).replace(/["\\]/g, ' ') + '"';
  const yearOf = (r) => Number(String(r['first-release-date'] || '').slice(0, 4)) || null;

  async function verifyYear(song, found) {
    if (found.isrc) {
      const years = (await musicbrainz('isrc:' + found.isrc)).map(yearOf).filter(Boolean);
      if (years.length) return Math.min(...years);
    }
    const years = (await musicbrainz(`recording:${phrase(song.title)} AND artist:${phrase(song.artist)} AND video:false`))
      .filter((r) => (r.score || 0) >= 90 && sameish(r.title, song.title))
      .filter((r) => (r['artist-credit'] || []).some((c) => sameish(c.name || (c.artist && c.artist.name), song.artist)))
      .map(yearOf).filter(Boolean);
    return years.length ? Math.min(...years) : null;
  }

  return { askAi, findTrack, verifyYear };
}

// ---- The builder ----
// sources: { askAi(years, avoid), findTrack(song), verifyYear(song, found) }
// onChange(): called whenever the number of unplayed songs changes.
function createBuilder({ sources, onChange = () => {}, onFatal = () => {}, rand = Math.random }) {
  const songs = [];        // { uri, year, title, artist } in the order built
  let next = 0;            // index of the next song to play
  const seenUris = new Set();
  const seenSongs = new Set();
  const redraw = [];       // M4: failed slots are redrawn in the same band
  let oldRedraws = 0;
  let running = 0;
  let stopped = false;

  const unplayed = () => songs.length - next;

  async function trySlot(slot) {
    for (const song of slot.songs || []) {
      const key = norm(song.title) + '|' + norm(song.artist);
      if (seenSongs.has(key)) continue;
      seenSongs.add(key);
      try {
        const found = await sources.findTrack(song);
        if (!found || seenUris.has(found.uri)) continue;
        const mbYear = await sources.verifyYear(song, found);
        if (!mbYear) continue;
        const year = acceptYear({ aiYear: Number(song.year), mbYear, spotifyAlbumYear: found.spotifyAlbumYear });
        if (!year || year < YEAR_MIN || year > YEAR_MAX || seenUris.has(found.uri)) continue;
        if (stopped) return true;
        seenUris.add(found.uri); // M4: no repeats within a game
        songs.push({ uri: found.uri, year, title: found.title || song.title, artist: found.artist || song.artist }); // S3: shown from the reveal
        onChange();
        return true;
      } catch (e) {
        if (e.fatal) throw e;
      }
    }
    return false;
  }

  async function worker() {
    running++;
    try {
      while (!stopped && unplayed() < KEEP_READY) {
        const years = Array.from({ length: BATCH_YEARS }, () => (redraw.length ? yearInBand(redraw.shift(), rand) : randomYear(rand)));
        let answer;
        try {
          answer = await sources.askAi(years, [...seenSongs].slice(-80));
        } catch (e) {
          if (e.fatal) throw e;
          await sleep(3000);
          continue;
        }
        for (const slot of Array.isArray(answer) ? answer : []) {
          if (stopped) break;
          if (!(await trySlot(slot))) {
            let band = bandOf(Number(slot.year));
            if (band === 'old' && ++oldRedraws > 12) band = 'new'; // Proposed cap, from the spike
            redraw.push(band);
          }
        }
      }
    } catch (e) {
      stopped = true;
      onFatal(e);
    } finally {
      running--;
    }
  }

  function topUp() {
    while (!stopped && running < PARALLEL && unplayed() < KEEP_READY) worker();
  }

  return {
    start: topUp,
    stop() { stopped = true; },
    unplayed,
    // M6: a song that failed to play once goes back to the front for one more try.
    putBack(song) { if (next > 0 && songs[next - 1] === song) next -= 1; onChange(); },
    // Round code (slice 4): the next song, or null if none is ready ("Finding the next song").
    take() {
      if (next >= songs.length) { topUp(); return null; }
      const s = songs[next++];
      onChange();
      topUp();
      return s;
    },
  };
}

module.exports = { createBuilder, realSources, randomYear, norm, sameish, acceptYear, KEEP_READY };
