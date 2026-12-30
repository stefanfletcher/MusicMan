# CLAUDE.md

This is I Am the Music Man, a music-year guessing game for private households. It runs on the host's laptop at home, and players join over the home Wi-Fi.

## Read first

- `docs/I Am the Music Man - Requirements Document.md`: what to build. Requirement IDs such as L5, T7 and M8 come from here. If the documents disagree, this one wins.
- `docs/TECH-PLAN.md`: the stack, the build slices and the file layout.
- `docs/I Am the Music Man - Player Instructions.md`: the words players see.

## Rules

- **The server is the source of truth.**
  - No game page ever receives a title, artist or year before the reveal, or a track URI or cover art at all. That includes the host's page.
  - No page ever receives how many songs are ready.
- **The music screen is served only to 127.0.0.1** in local mode. In online mode (`ONLINE=1`, O1 to O10, Proposed) it and every host-only address need the host PIN session. Players use the join link either way.
- **No npm packages.** Use Node 22's own modules. Ask before adding a package.
- **Put requirement IDs in code comments and test names.**
- **Keep logic you can test in pure modules** (as in `lobby.js` and `frog.js`), with network code in `index.js`.
- **Never write secrets to files or logs.** They come from environment variables.
- **Text style:** British English, plain words and no emoji in the interface text. Player emoji (L14) are the exception.
- **Before finishing:** run `npm test`, and add tests for new rules.
- **Proposed:** label anything not in the Requirements Document as Proposed, and tell the user.
- **Spotify:** its rules change, so check its current developer docs before relying on any Spotify capability.

## Commands

```text
npm test                                   run all tests
$env:DEV="1"; node server/index.js         run with test stand-ins for Spotify and songs (Windows)
```
