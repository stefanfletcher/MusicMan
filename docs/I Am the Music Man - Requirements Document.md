# Requirements Document: I Am the Music Man

Updated 30 December 2026. Added Proposed online mode (O1 to O10). Removed on 5 December 2026: Report bad clip (M12), End game (S7) and pausing when the host or music device drops (M10, L12).

## Introduction

This document defines what I Am the Music Man must do for its first playable release (MVP). Requirements use "shall" and carry an ID so they can be tested and tracked. Values marked as proposed are defaults to confirm in playtesting.

| Term | Meaning |
| --- | --- |
| Host | The player who volunteers to run the game. Their Spotify Premium account plays the music on a device they choose. The host plays like everyone else and counts as one of the players |
| Player | A lobby member who plays from a phone or laptop browser. The host is also a player |
| Laptop | The host's laptop at home. It runs the game server, so there is no hosting cost |
| Music screen | The game page on the laptop's browser. It starts the game, shows the QR code and join link, plays the music with Spotify's browser player and shows the timeline and scoreboard, never anyone's answers |
| Music device | The music screen, where the clips play |
| Online mode | Proposed: the same game run on a hosted server, with the music screen behind a host PIN, instead of on the host's laptop |
| Lobby | The waiting room and game session, reached by its join link or QR code |
| Round | One song, from clip to reveal |
| Stage 1 | Rounds where players answer Before or After a shown year |
| Stage 2 | Rounds where players place a block on a timeline |
| Tile | A year on a player's own timeline: the Stage 1 prompt year first, then the year of each song that player placed correctly (round 1 included) |
| Full timeline | Every year played so far: the Stage 1 prompt year and every revealed song year. Shown on the music screen and the leader screen |
| Streak | A player's current run of consecutive correct answers |
| Playlist | The random list of tracks generated for one game, with verified years. It is built from game creation and topped up for as long as the game runs |

## Actors and roles

Four actors interact with the game.

| Actor | Device | Responsibilities |
| --- | --- | --- |
| Host | Phone or laptop browser | Plays like any player. Also volunteers on the Who's hosting? screen from their phone, connects their Spotify Premium account on that phone, starts the game, can remove players, and can tap Next to skip ahead after a reveal |
| Player | Phone, or a laptop or tablet browser | Joins by QR code (or the link, on a laptop or tablet), waits until someone hosts, marks Ready, answers each round, sees own result |
| Game server | Host's laptop | Holds game state, picks songs, starts each clip on the music device, times rounds, checks answers, sends updates to every device |
| Music screen | Laptop browser | Starts the game, shows the QR code and join link, plays the music, and shows the timeline and scoreboard for the room |

## Game flow

A match is a loop of clip, answer and reveal, and the answer type changes after round 1.

1. **Join and lobby:** enter a name, wait until someone taps I'll host, then tap Ready. The host connects Spotify and starts.
2. **Rules:** players read at their own pace and tap Got it. There is no timer.
3. **Clip plays:** 15 seconds, no title.
4. **Round 1?** If yes, **Stage 1:** Before or After. If no, **Stage 2:** drag onto the timeline.
5. **Reveal:** results, then the leader for 5 seconds.
6. **10 tiles?** If no, go to the next song (back to step 3). If yes, **Winner:** win screen and Play again.

If nobody has reached 10 tiles after the reveal, the next song starts automatically. Otherwise the winner is announced.

## Lobby and joining

Players shall be able to go from scanning the QR code or opening the link to sitting in the lobby without installing anything or creating an account.

| ID | Requirement |
| --- | --- |
| L1 | Opening the game on the laptop's browser shall create a game and show its QR code and join link on the music screen, with a Copy link button. The join link carries an unguessable code; the code is never shown on its own, and players never type it. Players with a phone scan the QR code. Players without a phone open the link on their own laptop or tablet. Everyone must be on the home Wi-Fi. Phones shall not show a QR code. |
| L15 | A player without a phone shall play the whole game in a laptop or tablet browser, with layouts sized for that screen (see the design canvas). Each player uses their own device; two players shall not share one device, so answers stay private. |
| L2 | Scanning the QR code or opening the link shall open a web page, on a phone or laptop, asking only for a display name (1 to 16 characters). Duplicate names shall get a numeric suffix. The name, with the player's emoji (L14), shall appear on the lobby list, the reveal, the leader screen and the win screen. |
| L3 | Every device in the lobby shall show the list of joined members, updated live, with the host marked. |
| L4 | Each player other than the host shall be able to tap Ready, and undo it, once the lobby is open and before the game starts. Players may tap Ready before the host has connected Spotify. |
| L5 | The host shall count as Ready once their Spotify is connected (M1). The host's Start button shall unlock only when Spotify is connected, at least 2 players (host included) are Ready and at least 10 verified tracks are ready (M8). Players being Ready shall never start the game by itself: only the host starts it. The lobby shall hold at most 15 players, host included. |
| L6 | After the game starts, new scans shall see a "Game in progress" message and shall not join. |
| L7 | A player who loses connection shall rejoin as the same player within 5 minutes using a token stored in their browser. |
| L8 | The host shall be able to remove a player from the lobby. |
| L9 | A lobby with no activity for 30 minutes shall close. |
| L10 | After entering a name, every member shall see a Who's hosting? screen. Anyone who has joined shall be able to tap I'll host. The first tap the server receives wins and only one host is allowed. The lobby shall not open, and nobody can tap Ready, until a host exists. |
| L11 | The host shall be a player. The host shall be counted in the player count, the scoreboard, every round and any tiebreaker, and shall answer on their own device like everyone else. The host's answers are as private as anyone's (S3). |
| L12 | If the host leaves before the start, the lobby shall go back to Who's hosting?. The game does not pause during play. |
| L14 | Each player shall get a random emoji when they join, unique within the game, from a friendly list (proposed: animals, food and objects; no people, hands or flags). It shall appear next to their name everywhere the name appears. Proposed: it stays the same after Play again. |
| L13 | Host fair play: the host's device shall receive no more song information than any other player's. The server shall start each track on the music device through the Spotify Web API, so no track URI, title, artist, cover art or year reaches any game page, the host's included, before the reveal. The URI and cover art never reach a game page. |

## Rules intro and Stage 1 rounds

Before round 1 the game shall explain the rules, then run Stage 1 rounds where every player answers Before or After the same year.

| ID | Requirement |
| --- | --- |
| R1 | After the start, every device shall show a rules screen with no timer, so players can read at their own pace. It shall show how many players have tapped Got it, and advance when all of them have. Proposed: once the host has tapped Got it, they can tap Start without waiting, in case someone has wandered off. Rule text is defined in the Player Instructions document. |
| R2 | Each round shall play a 15-second intro (the first 15 seconds of the track; 15.0 s, tolerance 0.5 s) on the laptop's music screen (M13). Phones shall show a "Listening" state. |
| R3 | No title, artist, album art or year shall appear on any screen while the clip plays or while players answer. From the reveal, the song's title and artist are shown under its year (S3). Album art is never shown. |
| R4 | After the clip, every phone shall show the same prompt year Y between 1920 and 2026. |
| R5 | Y shall never equal the song's year. Proposed: 70% of rounds pick Y within 15 years of the song's year, 30% pick any year in range. |
| R6 | Each player shall choose Before or After. The choice shall lock on tap and not be changeable. |
| R7 | Players shall have 15 seconds to answer. No answer counts as incorrect. |
| R8 | An answer is correct when the song's year is less than Y for Before, or greater than Y for After. |
| R9 | Stage 1 shall be round 1 only. Stage 2 shall start at round 2. The Stage 1 prompt year shall start every player's timeline. A player who answered round 1 correctly also gets that song's year as a tile. |

## Stage 2 timeline rounds

From the first Stage 2 round, players shall no longer see a year prompt. Each player drags the song onto their own timeline, which only grows when they place a song correctly.

| ID | Requirement |
| --- | --- |
| T1 | Each player shall have their own timeline. Everyone's starts from the same point: the prompt year from Stage 1, plus the round 1 song's year for players who answered round 1 correctly. A correct placement adds that song's year as a tile, without duplicates; a wrong one adds nothing. The outer limits are 1920 and 2026. |
| T2 | Every player hears the same songs, but each phone shows only that player's own timeline. The music screen shall show the full timeline of every year played so far, during placement, at the reveal and on the leader screen. No player's own timeline is shown to anyone else. |
| T3 | Each phone shall show the player's timeline and one draggable song block. While the player drags, the space between the two years nearest their finger shall open up to make room for the block. Before the first tile and after the last also count. |
| T4 | Dragging shall work by touch. A tap-to-place alternative shall be provided (tap the space between two years). |
| T5 | The player may move the block until they tap Lock in or the timer ends. After locking, the answer cannot change. |
| T6 | Players shall have 25 seconds. If the block is placed when time ends, it locks automatically. If not placed, the answer is incorrect. |
| T7 | A placement is correct when the song's year falls inside the chosen gap. A year equal to a neighbouring tile counts as correct on either side. The outer gaps run to 1920 and 2026. A wrong placement scores no point that round and does not join that player's timeline. A missed song is gone: the player gets no second attempt at it, and the next round brings a new song. |
| T8 | After each reveal, the song's year shall stay on the timeline of every player who placed it correctly, and join the full timeline on the music screen. |

Example: with tiles 2004 and 2019 on your timeline, a song from 2020 placed between them is incorrect and is left off. Placed after 2019 it is correct, and 2020 joins your timeline.

## Scoring, reveal and winning

A player wins by getting 10 correct tiles on their own timeline, and the reveal keeps every player's score visible between songs.

| ID | Requirement |
| --- | --- |
| S1 | Each player shall have a tile count (their total correct) and a streak. A correct answer adds 1 to both. An incorrect answer resets the streak to 0 and leaves the tile count unchanged. The streak is shown for fun; it does not decide the winner. |
| S2 | Rounds shall be resolved for all players at the same time. No scores shall be shown until every connected player has locked in or the timer has ended. |
| S3 | The reveal shall show the song's year with its title and artist just below, whether each player was correct, and every player's streak and number of correct tiles. A player's own placement is shown only to that player and never to anyone else, including the host. With up to 15 players, the phone scoreboard shall use compact rows, highlight the player's own row and scroll if needed. |
| S4 | The first player whose tile count reaches 10 wins when the round resolves (see S5 if several do). Tiles already won are never taken away. |
| S5 | If several players reach the target in the same round, a tiebreaker round shall decide the winner among them only. The tied players see a random timeline of 5 tiles (5 song years chosen at random) and hear a new 15-second clip. The first tied player to lock in a correct placement wins. A wrong placement removes that player from the tiebreaker. If every tied player is wrong, a new tiebreaker round runs. Proposed: at time up, placed blocks lock by themselves, and if several are right, the one placed first wins; if none is right, a new tiebreaker round runs. |
| S6 | The reveal shall stay on screen for 8 seconds (proposed), then the leader screen (S9) shall show, then the next song shall start automatically. The host can tap Next to skip ahead. |
| S7 | There shall be no round limit. The game shall continue with new songs until a player reaches 10 tiles. |
| S8 | When the game ends, every device shall stop at once and show a congratulations screen naming the winner. The screen shall offer Play again, which returns everyone to the lobby with the same display names and streaks reset. Proposed: the host taps Play again, so nobody is pulled off the win screen by someone else; everyone then taps Ready again. |
| S9 | After the reveal, a leader screen shall show the name and tile count of the player with the most tiles for 5 seconds, with the full timeline of every year played. Ties on tiles go to the higher streak, then are shown together. The leader screen is skipped when the game ends. |

## Music and Spotify

The host's Spotify Premium account plays the audio on the laptop's music screen, while a playlist generated fresh for each game decides which track plays and what the correct year is. Spotify's current developer rules must be confirmed before build.

| ID | Requirement |
| --- | --- |
| M1 | The host shall connect their own Spotify Premium account (OAuth with PKCE) from their own phone, where their Spotify is usually signed in. Spotify only accepts a sign-in that returns to a secure (HTTPS) address or to the device's own loopback address (checked against Spotify's docs, 4 December 2026), so Spotify returns to a small sign-in page hosted free on GitHub Pages (https://stefanfletcher.github.io/MusicMan/), which forwards the phone straight back to the laptop on the home Wi-Fi. That page shall only forward to private home-network addresses. This route passed its spike on 4 December 2026 (Pixel phone, home Wi-Fi). Fallback: sign in on the laptop through http://127.0.0.1. Other players shall not need Spotify. |
| M2 | Each playlist entry shall hold: Spotify track URI, verified original release year and decade. |
| M3 | Release years shall be verified against a second source, not taken from Spotify's album date alone. |
| M4 | Songs shall be completely random in every game, with no fixed song list. The server shall draw a random year for each round slot: about 10% of slots from 1920 to 1949, about 30% from 2000 to 2009 (Proposed, 5 December 2026), and the rest from 1950 to 1999 or 2010 to 2026, with each year equally likely within its band. For each slot it shall ask an AI model for a well-known UK or US song from that year with a recognisable, audible intro, along with its original release year, find it on Spotify, and verify the year against a second source. Tracks that fail verification shall be replaced. No song shall repeat within a game. |
| M5 | The server shall start playback on the music device from the start of the track (position 0) through the Spotify Web API, and pause after 15 seconds. Each track shall be played on its own, not from a playlist or album, so no playlist name appears in the Spotify app. Proposed: before the start, the host can play a test clip as often as needed, from their phone or the laptop, for example while pairing a speaker. Tapping again restarts it. It cannot be played once the game has started. |
| M6 | If a track fails to play twice, the round shall be skipped with no effect on streaks. |
| M7 | There shall be no filter on explicit tracks. |
| M8 | Playlist building shall start when the game is created and continue in the background for as long as the game runs, with no upper limit on the number of songs. The host shall be able to start the game once at least 10 verified tracks are ready (proposed). During play the server shall keep at least 5 verified tracks (proposed) ready ahead of the current round, so a game that runs to 50 songs or more never waits for the next one. The number of songs ready shall not be shown on any screen: the host's checklist shows only whether the game is prepared. Proposed approach: small AI batches running side by side. |
| M9 | Spotify attribution and display rules shall be reviewed and followed (verify against current Spotify docs), while still hiding track details until the reveal (R3). |
| M10 | Removed 5 December 2026: the game does not pause if the music device drops. A clip that fails is handled by M6. |
| M11 | The game shall show no Spotify track details on any game screen or on the music screen before the reveal. From the reveal it shows the title and artist only (S3), never the cover art or URI (L13). |
| M12 | Removed 5 December 2026: there is no Report bad clip button. |
| M13 | Playback route: the music shall play in the music screen on the laptop, using Spotify's browser player (Premium needed). The server sends the play and pause commands through the Web API, never a game page. This route passed the step 2 spike. |

## Online mode (Proposed, 30 December 2026)

The same game can also run on a hosted server, so the host can play at a friend's house without bringing the laptop. Local mode (the sections above) stays the default and works exactly as before. Everything here is Proposed.

| ID | Requirement |
| --- | --- |
| O1 | Online mode shall be switched on by the setting ONLINE=1. Without it, the game runs in local mode, unchanged. Online mode is the same code, not a copy. |
| O2 | Online mode shall need two settings: PUBLIC_URL (the hosted https address) and HOST_PIN (at least 8 characters). If either is missing or invalid, the server shall refuse to start and say which. |
| O3 | The join link and QR code shall use PUBLIC_URL. Phones join over the internet and need not be on the same Wi-Fi as the music screen. |
| O4 | In local mode the music screen and host controls are open only to the laptop itself (L1, M13). In online mode they shall need the host PIN: the music screen shows a PIN page, and a correct PIN starts a session that lasts 12 hours, kept in a cookie that is HttpOnly, Secure and SameSite Strict. The PIN shall never appear in a page, a link or a log. |
| O5 | Wrong PINs shall be limited: 5 wrong guesses from one address lock that address out for 15 minutes, and 30 wrong guesses from anywhere in 15 minutes lock the PIN page for everyone for 15 minutes. |
| O6 | Spotify sign-in shall return straight to PUBLIC_URL/spotify/callback, so the GitHub Pages bounce page is not used. The host adds that address to the Spotify app's redirect addresses once (verify against current Spotify docs). |
| O7 | Behind a hosting service's proxy, rate limits (N7) shall use the client address from the last entry of the X-Forwarded-For header, not the proxy's own address. |
| O8 | All keys (SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, ANTHROPIC_API_KEY, HOST_PIN) shall be settings on the hosting service only, never in the repository, a file or a log (N6). |
| O9 | Online pages shall carry basic security headers (no framing, no content sniffing). |
| O10 | The music plays in the music screen, which is a desktop browser tab on any computer that has opened the game address and entered the PIN (M13). Only one music screen plays at a time. All other rules (L13, N2, M11) apply unchanged, with one game at a time and state kept in memory. A free hosting plan may put the game to sleep when idle (verify with the host). |

## Non-functional requirements

| ID | Area | Requirement |
| --- | --- | --- |
| N1 | Realtime | State changes shall reach all devices within 500 ms (95th percentile) over WebSockets. The server shall be the source of truth and shall time-stamp answers. |
| N2 | Fair play | The correct year shall not be sent to any phone until the reveal. Answers shall be validated on the server, and no player's answer or placement shall ever be sent to another player or the host. No title or artist shall be sent to any game page, the host's included, before the reveal, and no track URI ever. |
| N3 | Capacity | One lobby shall support 15 players, host included. The MVP runs one game at a time on the laptop. |
| N4 | Compatibility | The game shall work on all recent devices: iOS and iPadOS 16 or later, Android 10 or later, and the latest two major versions of Chrome, Edge, Safari and Firefox. The host's controls shall work on phones and laptops, and the music screen shall scale to large screens. |
| N5 | Accessibility | Target WCAG 2.2 AA: text contrast, 44 px touch targets, a non-drag alternative, and no reliance on colour alone for right or wrong. |
| N6 | Privacy | Collect only the display name. No player accounts. Delete lobby data 24 hours after the game ends. Store Spotify tokens encrypted and never expose them to players. |
| N7 | Security | Join links shall carry an unguessable code, join attempts rate-limited, and each player token tied to one lobby. |
| N8 | Reliability | A disconnected player or host shall be able to resume the current round state on return. |
| N9 | Language | English only for the MVP. |
| N10 | Connectivity | The game shall work over the home Wi-Fi the laptop is on, and shall recover from short drops without losing the game state. Mobile data is not supported in the MVP. Proposed later option: a free tunnel for a secure public link. |

## Design and experience

The game shall look and feel like a polished party game, built for phones first and scaled up for big screens. The visual style is a direction to confirm in a design pass before build.

| ID | Requirement |
| --- | --- |
| D1 | Phone first: every player screen shall be designed for portrait phones from 360 px wide, one-handed, with controls at least 44 px, safe-area insets for notches, and dynamic viewport height so browser bars never clip the screen. Landscape and tablets shall also work. |
| D2 | Responsive music screen: the QR code, lobby, timeline and scoreboard shall scale to the laptop screen, or a TV it is connected to, and stay readable across a room. The host's own controls sit on their phone's game screens. |
| D3 | Visual style (proposed): a bold dark theme with neon gradient accents, large type, glow and depth, and one distinct colour per player used on the scoreboard, timeline and reveal. |
| D4 | Motion: every state change shall be animated. Examples: players pop into the lobby, an animated equaliser while the clip plays (decorative, since Spotify audio cannot be analysed), spring-snap timeline tiles, a spinning year counter on reveal, a growing streak flame, and confetti for the winner. |
| D5 | Animations shall run at 60 fps using GPU-friendly transforms and shall respect the device's reduced-motion setting. |
| D6 | Right and wrong shall be shown by colour, icon and motion together, with a haptic buzz where the browser supports it (not iOS Safari). Proposed: while a player drags the song block, the phone buzzes gently until they let go, and the block pops as it drops into a gap. |
| D7 | Performance: the join page shall be interactive within 2 seconds on a mid-range phone over home Wi-Fi. Target under 250 KB of compressed JavaScript for the player app (proposed). |
| D8 | Player phones shall request a screen wake lock so they do not sleep mid-game, where the browser supports it. Browsers usually allow this only on secure pages, so over home Wi-Fi it may not work: the lobby shall show a short tip to keep the screen on (proposed). |
| D9 | The game pages shall stay silent in the MVP so the only sound is the host's Spotify playback. Sound effects are a later option. |
| D15 | Pip the frog (proposed name): an original anime-style frog shall pop up on each player's phone during Stage 2 placement, in about half of rounds (proposed), for 3 seconds, with a random comment from a line pool, for example "This is a tough one" or "I wouldn't place that there!". Pip may also react once per round when the player first places the block. Each phone decides at random, so players see Pip at different times. |
| D16 | Pip shall get no song or answer data (N2), so his comments are random and never a hint. He shall not cover the countdown ring or Lock in, taps shall pass through him, he shall be silent (D9), and with reduced motion on he shall fade instead of hop. On the listening screen (D17), where there is nothing else to tap, tapping him squashes him. |
| D17 | Proposed: Pip shall also appear on the listening screen, on every phone and the music screen, hopping along the bottom of the screen now and then and turning round at the edges. Tapping him shall squash him flat with a short comment (for example "Oof!"), then he slowly puffs back to normal over about 2 seconds and carries on hopping. He leaves when the listening screen ends. He gets no song data (D16). With reduced motion on he stays put, and a tap still squashes him. |
| D10 | Accessibility rules in N5 still apply to the neon theme: contrast of at least AA and no reliance on colour alone. |
| D11 | The test matrix shall include a small iPhone, a current iPhone, a mid-range Android phone, an iPad and a laptop. |
| D12 | Countdown ring: every timed phase shall show a small circular timer on every player's phone and on the music screen. The phases are the clip (15 s), the Stage 1 answer (15 s), Stage 2 placement (25 s), the reveal (8 s), the leader screen (5 s) and the tiebreaker. The ring starts full and empties by an equal share every second until it is gone at zero. |
| D13 | The ring shall sit in the same place on every screen and stay visible while a player drags a tile, never hidden under a finger or the timeline. It shall show the seconds left as a number. In the last 5 seconds it shall change colour and also pulse, so the warning does not rely on colour alone. With reduced motion on, it shall step down each second instead of sweeping smoothly. |
| D14 | Timer sync: the server shall own each deadline and send the end time. Phones shall draw the ring from that time, so every device reaches zero together (within 200 ms). After a reconnect, the ring shall resume at the correct point. At zero, input shall lock and the answer shall be handled as in R7 and T6. |

## Technology and build

Claude Code shall build the game from these documents, using the technologies below. Items marked proposed are defaults Claude Code may change if it explains why.

| ID | Requirement |
| --- | --- |
| X1 | Claude Code builds the game from this Requirements Document. Requirement IDs shall appear in code comments and test names where practical. |
| X2 | Server: Node.js (proposed: Express). The server holds all game state and is the source of truth. |
| X3 | Client: JavaScript, HTML and CSS in a responsive web app that adapts to the device size and browser. No native app. A light framework or none (proposed). |
| X4 | Ajax: one-off actions such as creating a lobby, joining, submitting an answer and the Spotify sign-in callback shall use fetch calls to JSON endpoints. |
| X5 | Live updates (lobby changes, round starts, timers, reveals) shall use WebSockets (proposed: Socket.IO), falling back to Ajax polling if a connection blocks them. |
| X6 | Hosting: the Node.js server runs on the host's laptop at home, so there is no hosting cost. Players reach it over the home Wi-Fi. The code is kept on GitHub. Lobby state lives in memory, so a server restart ending a game is acceptable. Proposed (30 December 2026): the same code can also run on a hosted server (online mode, O1 to O10); the laptop stays the default. |
| X10 | Spotify access: the app stays in Spotify's Development Mode, which allows up to 5 Spotify users, each added to the app's allowlist by hand (checked against Spotify's docs, 4 December 2026). Only hosts count; players need no Spotify. |
| X7 | Spotify sign-in shall use the Authorization Code flow with PKCE. Tokens stay on the server for the life of the lobby. |
| X8 | The AI playlist calls shall run on the server, starting at lobby creation and continuing during play, with the API key kept on the server only. |
| X9 | Automated tests shall cover answer checking, timeline gaps, streaks, the tiebreaker, answer privacy and the weighted year draw. The device matrix in D11 is tested by hand. |

## Data model and events

The server owns five entities. Phones receive only what they need for the current step.

| Entity | Key fields |
| --- | --- |
| Lobby | id, join code (inside the link only), host id, status (waiting for host, lobby, playing, ended), Spotify connected, music device id, settings (answer times) |
| Player | id, lobby id, name, emoji, is host (the host also plays), rejoin token, ready, connected, streak, total correct, total answer ms |
| Song | id, game id, Spotify URI, original year, title, artist |
| Round | id, lobby id, number, song id, stage, prompt year (Stage 1), started at, revealed at |
| Answer | id, round id, player id, choice (Before or After) or gap index, correct, answered at |

Realtime events sent between server and devices:

- `player_joined`, `host_chosen`, `spotify_connected`, `player_ready`, `game_started`
- `round_started`, `clip_ended`, `prompt_shown`
- `answer_submitted` (phone to server)
- `round_revealed`, `game_over`

## Edge cases and error handling

| Situation | Required behaviour |
| --- | --- |
| Player disconnects mid-round | Answer counts as incorrect if not locked by the timer. They can rejoin and continue. |
| Laptop, music screen or Spotify drops | The game does not pause. A clip that fails to play twice is skipped (M6). |
| All players lock in early | The reveal starts immediately without waiting for the timer. |
| Song year equals a timeline tile | Counts as correct for either neighbouring gap (T7). |
| Two songs share a year | The timeline keeps one tile for that year. |
| Phone locked or app backgrounded | On return, the phone shows the current step, not a stale one. |
| Two people tap I'll host at once | The first tap the server receives wins. The other sees who is hosting (L10). |
| The host's Spotify is not Premium | The host sees a message and can hand hosting to someone else. |
| The host leaves before the start | The lobby goes back to Who's hosting? (L12). |
| A phone cannot reach the game | It is not on the home Wi-Fi. Join the Wi-Fi and scan again. |
| Player opens the join link twice | They stay one player, using the stored token. |
| Everyone disconnects | The game does not pause. Players can rejoin with their stored token. |
| The game runs to 50 songs or more | Playlist building keeps going, so a new verified song is always ready (M8, S7). |
| Track unavailable in the host's region | Skip and pick another (M6). |
| Playlist building falls behind | If no verified track is ready when the leader screen ends, every device shows "Finding the next song" and the game waits, then continues. Streaks are unaffected (M8). |

## Acceptance criteria

The MVP is accepted when these checks pass. Open design decisions are listed in the project brief.

- [ ] **Join:** Given a game open on the laptop, when 3 phones on the home Wi-Fi scan the QR code on the laptop screen, then all 3 appear on each phone and on the music screen within 3 seconds.
- [ ] **No phone:** Given a player opens the join link on their own laptop on the home Wi-Fi, then they can join, answer every round and see the reveal in a laptop layout.
- [ ] **Phone sign-in:** Given the host taps Connect Spotify on their phone, then they sign in to Spotify and return to the game lobby on the same phone with Spotify shown as connected.
- [ ] **Clip:** Given a round starts, then 15 seconds (plus or minus 0.5) of the track's intro plays on the music device and no title, artist or year is visible on any screen until the reveal.
- [ ] **Song name:** Given the reveal shows, then the song's title and artist appear just below its year on every phone and on the music screen.
- [ ] **Seed tile:** Given round 1 showed the prompt year 1985 and the song was from 1979, when round 2 starts, then a player who answered Before has two tiles (1979 and 1985), and a player who answered After has one tile (1985).
- [ ] **Host:** Given 4 members on the Who's hosting? screen, when one taps I'll host, then the lobby opens for all 4, the host stays in the player list and count, and a second tap on I'll host is refused.
- [ ] **Start gate:** Given every other player is Ready and 10 songs are ready, when the host has not connected Spotify, then Start stays locked. Once Spotify is connected, only the host can start.
- [ ] **Quick start:** Given a new lobby, when 10 tracks are verified, then the host can start the game while the rest of the playlist keeps building, and a verified track is ready each time a leader screen ends.
- [ ] **Long game:** Given a game reaches round 60 with no winner, then a verified song is ready each time a leader screen ends, no song repeats, and no screen shows how many songs are ready.
- [ ] **No retry:** Given a player placed a song wrongly, when the next round starts, then a different song plays and the player has no way to place the missed one again.
- [ ] **Emoji:** Given 15 players join, then each has a different emoji, shown next to their name in the lobby and on every scoreboard.
- [ ] **No code:** Given any game screen, then no join code is shown on its own, no phone shows a QR code, and a player can join from the laptop's QR code or link alone.
- [ ] **Pip listening:** Given the listening screen, then Pip hops along the bottom now and then, and a tap squashes him before he recovers and hops on.
- [ ] **Pip:** Given 20 Stage 2 rounds on one phone, then Pip appears in roughly half, never covers the ring or Lock in, and the phone's code gives him no song or answer data.
- [ ] **Era mix:** Given 1,000 test year draws, then between 8% and 12% fall before 1950 and between 26% and 34% fall from 2000 to 2009 (automated test).
- [ ] **Privacy:** Given player A has placed a tile, when the reveal and scoreboard show, then no other player and not the host can see where A placed it.
- [ ] **Stage 1:** Given prompt year 1985 and a song from 1979, when a player taps Before, then the answer is correct and their streak rises by 1.
- [ ] **Stage 2 miss:** Given tiles 2004 and 2019 and a song from 2020, when a player places the block between 2004 and 2019, then the answer is incorrect, their streak resets to 0 and 2020 is not added to their timeline.
- [ ] **Stage 2 hit:** Given the same tiles, when a player places the block after 2019, then the answer is correct.
- [ ] **Simultaneous reveal:** Given 4 players, when 3 have locked in, then no scores show until the fourth locks in or the timer ends.
- [ ] **Win:** Given a player with 9 tiles, when they place a song correctly, then the game ends and every device stops, congratulates them by name and offers Play again.
- [ ] **Own timeline:** Given a player places a song wrongly, when the next round starts, then that year is not on their timeline, the tiles they already had are still there, and the music screen's full timeline includes it.
- [ ] **Reconnect:** Given a player loses signal for 60 seconds, when they reopen the page, then they return to the current step with their streak intact.
- [ ] **Fairness:** Inspecting network traffic on a phone before the reveal shall not expose the song's year.
- [ ] **Host fairness:** Inspecting network traffic on the host's own game page shall not expose the track URI at any point, or the title, artist or year before the reveal.
- [ ] **Online PIN:** Given online mode, when a browser without the PIN opens the game address, then it sees only the PIN page, no music screen data and no QR code, and every host-only address refuses it.
- [ ] **Online lockout:** Given online mode, when one address enters 5 wrong PINs, then it is locked out for 15 minutes even if the sixth guess is right.
- [ ] **Online link:** Given online mode, then the join link and QR code use PUBLIC_URL, and the Spotify sign-in returns to PUBLIC_URL/spotify/callback.
- [ ] **Local unchanged:** Given ONLINE is not set, then the music screen opens only on the laptop and every other behaviour in this document is unchanged.
