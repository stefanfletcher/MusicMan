# Tech plan: I Am the Music Man

Step 5. Updated 30 December 2026. Items marked Proposed can change if the reason is written down here.

## Stack

| Part | Choice | Requirement |
| --- | --- | --- |
| Server | Node.js 22 or later, plain `http` module | X2 |
| Live updates | WebSockets, using a small built-in server (`server/ws.js`) | X5 |
| One-off actions | `fetch` to JSON endpoints under `/api/` | X4 |
| Pages | Plain HTML, CSS and JavaScript, no framework | X3 |
| QR code | `qrcode-generator` loaded from cdnjs on the music screen | L1 |
| Tests | `node --test` | X9 |

Proposed: no npm packages. This changes the proposed Express (X2) and Socket.IO (X5) for these reasons:

- There is nothing to install. You run `node server/index.js` and it works.
- It matches the two spikes, which also used no packages.
- The game needs very little from a framework.

The trade-off is that X5's fallback to Ajax polling is not built. Phones reconnect by themselves after a drop instead.

## Where things run

- **Laptop:** runs the server, and opens the music screen at `http://127.0.0.1:8888`.
  - The music screen is served only to the laptop itself.
  - Spotify's browser player needs a secure page, and the browser treats 127.0.0.1 as secure (M13).
- **Players:** open `http://<laptop's Wi-Fi address>:8888/j/<code>` from the QR code or the link (L1).
  - The code is 16 random characters and lives only in the link (N7).
- **GitHub:** holds the code (X6).
  - GitHub Pages hosts only the sign-in bounce page, `bounce/index.html` (M1).
  - Proposed: put the bounce page in its own small public repo. It holds no secrets, and Pages on a private repo may need a paid plan (verify against current GitHub docs).

## Online mode (Proposed)

- Set `ONLINE=1`, `PUBLIC_URL` (https) and `HOST_PIN` (8 or more characters). Local mode is the default.
- The music screen and host controls need the PIN (cookie session, 5-guess lockout per address, 30 guesses lock everyone for 15 minutes).
- The join link uses `PUBLIC_URL`, and Spotify returns straight to `PUBLIC_URL/spotify/callback`. The bounce page is not used.
- The host service only needs to run `node server/index.js` and pass its port in `PORT`. Keys are settings on the service.

## Privacy and fair play

- The server holds all game state.
- Each device gets its own view, built by `viewFor` in `server/lobby.js` (N2).
- No view ever carries a track URI, title, artist, year or song count (L13, M8). The tests check this.
- Secrets are environment variables typed into PowerShell and never written to files:
  - `SPOTIFY_CLIENT_ID`
  - `SPOTIFY_CLIENT_SECRET`
  - `ANTHROPIC_API_KEY`

## Build slices

| Slice | What | Done when |
| --- | --- | --- |
| 1 (done) | QR join, Who's hosting?, Ready, the host checklist and Start, on phones and laptops. Spotify and songs are test stand-ins (`DEV=1`) | 3 phones on your Wi-Fi reach "Game on" |
| 2 (done) | Bounce-page spike, then the real Spotify sign-in on the host's phone and the browser player on the music screen | The host connects from their phone and a test clip plays on the laptop |
| 3 (done) | The song builder from `spikes/playlist-spike.js` moved into the server, running in the background (M4, M8) | "Game prepared" comes from 10 real verified songs |
| 4 (done) | Rules, round 1 with real music, countdown ring, reveal and leader screen | Step 6: three phones play round 1 together |
| 5 (built and tested) | Timeline rounds, Pip, tiebreaker, win and Play again. Report bad clip (M12), End game (S7) and pausing on a drop (L12, M10) were removed on 5 December 2026. On 5 December 2026 all 48 checks passed and a full game in test mode played from join to win and Play again with no page errors | Step 7: every acceptance check passes |
| 6 (Proposed) | Online mode: the same code on a hosted server, with a host PIN, a public address and a direct Spotify return (O1 to O10) | Local mode unchanged, and a full game plays in online mode in a headless browser |

## Files

```text
server/index.js    HTTP routes, the WebSocket hub, one game at a time
server/lobby.js    lobby rules (pure, tested)
server/frog.js     Pip's timing and lines (pure, tested; also served to phones as /frog.js)
server/round.js    round, timeline, win and tiebreaker rules (pure, tested)
server/ws.js       small WebSocket server
public/            music screen (music.*), player page (play.*), shared style and helpers
test/              node --test suites
bounce/index.html  Spotify sign-in bounce page for GitHub Pages (slice 2)
spikes/            the step 2 and step 3 spike scripts, kept for reference
docs/              the four project documents and this plan
```
