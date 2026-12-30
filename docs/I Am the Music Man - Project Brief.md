# Project Brief: I Am the Music Man

Updated 30 December 2026.

## Overview

I Am the Music Man is a phone-based party game where everyone in a room hears the same 15-second intro and guesses when the song was released. Each player builds their own timeline from the songs they place correctly, and the first to 10 tiles wins.

Players join by scanning a QR code or opening a link, so there is no app to install and no account to create. The first round asks a simple before-or-after question about a year. From the second round on, the game switches to a harder drag-and-drop timeline, so the game gets tougher the longer it runs.

## Problem and opportunity

Guessing the era of a song is something anyone in a room can attempt, even without knowing the title or artist. Most music quizzes ask for names, which shuts out casual listeners.

Timeline-placement games already work as physical card games, but they need a box of cards, a host to read them out and someone to check answers. A browser game removes all three and adds simultaneous play, so nobody sits waiting for a turn.

## Goals and success metrics

The game should get a group from scanning to playing in under a minute and finish a full match in 10 to 20 minutes. These targets are starting proposals to confirm in playtests.

| Goal | Proposed target |
| --- | --- |
| Fast join | Scan to lobby in under 15 seconds (median) |
| Short rounds | One round, from clip to next song, in about 55 seconds |
| Fair play | Every player hears the same clip and gets the same time limit |
| Completion | 80% of started games reach a winner |
| Group size | 2 to 15 players per lobby, host included |
| Playback reliability | Clip starts within 1.5 seconds of the round beginning, in 99% of rounds |
| Look and feel | Phone-first, bold dark visuals with smooth 60 fps animation on all recent phones, tablets and big screens |

## Audience and use cases

The game is for groups of 2 to 15 people in one private household who want a quick, social game: house parties and family gatherings at home.

- **Host:** one player who volunteers before the lobby opens. They play like everyone else, connect their Spotify Premium, pick where the music plays and start the game.
- **Players:** everyone else, using their own phone or laptop browser.
- **Skill level:** casual. No music knowledge beyond a feel for decades is needed.

## Core concept

Each round plays the first 15 seconds of a song with no title or artist shown. Players answer privately on their phones, then the room sees the real year, the song and artist, and each player's streak.

1. The host opens the game on their laptop at home. Players on the home Wi-Fi scan the QR code on the laptop screen and enter a name. Anyone without a phone opens the link on their own laptop or tablet. The lobby opens once one of them taps I'll host.
2. Players tap Ready. The host connects Spotify on their phone, then starts once at least 2 players (host included) are Ready and the first 10 songs are ready.
3. A rules screen explains how the game works.
4. The first 15 seconds of a song play from the laptop.
5. Each player answers on their phone.
6. When everyone has answered, the reveal shows the true year and every player's streak, then the current leader for 5 seconds.
7. Rounds repeat until one player has 10 tiles on their own timeline.

The game has two stages of difficulty.

| Stage | When | Question | Counts as correct when |
| --- | --- | --- | --- |
| 1 | Round 1 only | A year from 1920 to 2026 is shown. Choose Before or After. This year starts every player's timeline; players who answer right also get the song's year. | The song's release year is on the chosen side of the shown year |
| 2 | Round 2 onward | Drag a block onto your own timeline, which starts from the Stage 1 year and grows only when you place a song right. | The song's release year falls between the two years either side of the block |

## Scope

The MVP delivers one complete, playable match from QR join to winner screen.

**In scope (MVP)**

- QR code or link join and live lobby
- Start agreement and rules screen
- Stage 1 (before or after) and Stage 2 (timeline) rounds
- Reveal screen with per-player streaks
- Win screen and rematch option
- A random playlist generated for every game, with verified release years, built while players join and topped up during play
- Host volunteering: one player runs the game and the music and still plays
- A random emoji next to every player's name, and no codes to type
- Pip the frog, who pops up during timeline rounds with joking comments, and hops about the listening screen (tap him to squash him)
- A countdown ring on every timed screen, so players always see how long is left
- A bold, animated visual design built for phones first, with a laptop music screen that shows the QR code, plays the music and shows the scoreboard
- Proposed (30 December 2026): an online mode that runs the same game on a hosted server behind a host PIN, so the host can play at a friend's house without the laptop. The laptop version stays the default

**Later**

- Player-chosen Spotify playlists
- Genre or decade packs
- Team mode
- Sound effects and custom avatars

**Out of scope**

- Player accounts and persistent leaderboards
- Remote play across locations
- Showing song or artist names before the reveal

## Risks and dependencies

Spotify is the largest dependency. The Spotify points below reflect my understanding of its platform rules and must be checked against current developer documentation before build.

| Risk | Impact | Proposed mitigation |
| --- | --- | --- |
| Spotify no longer offers 30-second preview URLs to new apps, and audio analysis endpoints are deprecated | Cannot pick a chorus automatically or play short previews | Play through Spotify on a device the host picks (a speaker, the browser player on a laptop music screen, or the Spotify app on a phone), and start every clip at the beginning of the track, so no chorus timing is needed |
| The Web Playback SDK does not run in iPad or iPhone browsers, and playback control needs Premium | A phone cannot play audio from the game page | The music plays on the laptop's music screen, started by the server through the Web API. The host needs Premium and players need nothing |
| Spotify release dates often show the album or remaster date, not the original release | Wrong answers marked correct | Verify each track's original year against a second source such as MusicBrainz before it enters the playlist |
| Spotify Development Mode allows at most 5 Spotify users per app, and wider access needs a registered business with 250k monthly users (checked 4 December 2026) | Only 5 people can ever host | Keep it small (decided): up to 5 hosts added by hand to the allowlist. Players need no Spotify |
| Spotify sign-in from the host's phone needs an HTTPS return address, but the laptop is on plain home Wi-Fi | The host cannot connect Spotify from their phone | A free sign-in bounce page on GitHub Pages forwards back to the laptop. Passed its spike on 4 December 2026; fallback is signing in on the laptop |
| The game runs on the host's laptop over home Wi-Fi (decided) | No mobile data, no public link, and the screen wake lock may not work | Friends join the home Wi-Fi. A free tunnel is a later option |
| Browsers block autoplay audio | Clip fails to start | The host taps once to start playback, which satisfies autoplay rules. Players' phones stay silent |
| Home Wi-Fi is slow or drops | Players miss rounds | Auto-reconnect, short timeouts and a clear "waiting for you" state |
| Year range is capped at 2026 (decided) | No songs exist for future years | Range is 1920 to 2026 |
| AI-chosen songs may have a wrong year, or an intro that is quiet or hard to recognise | Unfair rounds | Verify years against a second source, ask for well-known songs only, and test intro quality in the prototype phase |
| Songs from before 1950 are often hard to verify (reissue dates) and less well known (spike, 4 December 2026) | More rejected songs and unfamiliar clips | About 10% of songs come from 1920 to 1949 (decided) |
| Building and verifying songs is slow: about 25 seconds per AI call, and MusicBrainz allows about 1 request a second (spike, 4 December 2026) | The game starts late or waits between songs | Start once 10 songs are verified, keep building for as long as the game runs, and keep 5 songs ready ahead of play |
| Online mode puts the music screen and host controls on a public address (Proposed) | Strangers could play music through the host's Spotify, or guess the PIN | A host PIN of at least 8 characters, lockouts after wrong guesses, secure cookies, and keys held only in the hosting service's settings (O4, O5, O8) |

## Phases and gates

Work runs in five phases, and no phase starts until the gate above it is met. Phases are not to scale; durations will be set once the team and the Spotify answers are known.

1. **Discover:** confirm Spotify terms, prove clip playback, settle the open questions.
   - Gate: Spotify playback and terms confirmed.
2. **Prototype:** lobby, QR join and Stage 1 rounds with a generated playlist, tested on phones.
   - Gate: a group can join and play Stage 1 without help.
3. **Build MVP:** Stage 2 timeline, reveal, win screen, rematch and the full playlist generator.
   - Gate: all acceptance criteria pass.
4. **Playtest:** real groups tune the timers, the Stage 2 switch round and the target of 10 tiles.
   - Gate: 80% of test games reach a winner.
5. **Launch:** release for private household use, and track the success metrics.

## Open questions

**Decided:** the game is for private household use only. The host is a player: anyone can volunteer before the lobby opens, and their Spotify Premium account plays the music on a device they choose. The game cannot start until the host has connected Spotify, and only the host starts it. Clips are the first 15 seconds of a song, and the song and artist show from the reveal. Round 1 is Stage 1, and its prompt year starts every player's own timeline; a right answer adds the song's year. A right placement stays on your timeline and a wrong one is left off; the laptop shows every year played. Players have 15 seconds in Stage 1 and 25 seconds in Stage 2, and the leader is shown for 5 seconds. A song year equal to a tile counts on either side. The target is fixed at 10 tiles, and ties go to a tiebreaker on a random 5-tile timeline. The year range is 1920 to 2026, with about 10% of songs from before 1950 and about 30% from 2000 to 2009, and every game uses a freshly generated random playlist of UK and US songs with no explicit filter. The game can start once the first 10 songs are verified, and new songs keep being built however long the game runs, so the next song is always ready. There is no round limit, and the number of songs ready is never shown. A missed song is not offered again. Up to 15 players, each with a random emoji. Players join from the QR code on the laptop, or the link on a laptop or tablet if they have no phone; the join code is never shown. The host connects Spotify from their phone. The game runs on the host's laptop over home Wi-Fi, with no hosting cost, and the code lives on GitHub. Keep it small: up to 5 hosts on the Spotify allowlist. Pip the frog jokes during timeline rounds but never knows the answer. The scoreboard shows each player's tiles and streak, and nobody ever sees another player's timeline or placements. Proposed (30 December 2026): an optional online mode runs the same code on a hosted server, and local mode stays the default.

Still open:

- [ ] How many players should we playtest with? [3, 8 and 15 to check pacing and the timeline gap sizes]
- [ ] How long should the reveal stay on screen before the leader screen? [8 seconds]
- [x] Does the GitHub Pages sign-in bounce work from the host's phone? [Yes: passed on 4 December 2026]
- [ ] Does the screen wake lock work over home Wi-Fi on our phones? [Test in the prototype; otherwise rely on the keep-the-screen-on tip]
