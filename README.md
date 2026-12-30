# I Am the Music Man

A music-year guessing game for a room full of friends. It runs on your laptop at home, and everyone joins with their phone.

## Run a game

You need Node.js 22 or later, and nothing else to install.

1. Double-click **Start Music Man.cmd** in this folder. The first time, it asks for your Spotify Client ID, Spotify Client Secret and Anthropic key (paste each one; the typing stays hidden). It then asks whether to remember them on this laptop. Say yes and next time it starts straight away. It opens the music screen full screen and the window closes; the game keeps running in the background. Press F11 to leave full screen.

   - Keys are never saved in this folder. Remembered keys live in your Windows account's environment variables. To remove them, run `.\start.ps1 -Forget` in PowerShell.
   - **Start Music Man (test).cmd** starts test mode, with no keys needed.
   - **Stop Music Man.cmd** stops the game when you are done.

2. Check the start-up lines say "Songs: on" and "Spotify: on".
3. The music screen opens at http://127.0.0.1:8889 and shows the QR code.
4. Phones on the same Wi-Fi scan the QR code. One player taps I'll host, then Connect Spotify, and signs in.
5. On the laptop, click "Click here to turn on the sound".

The host's checklist ticks "Game prepared" once 10 real songs are verified, which takes a minute or two.

**Test mode:** you get a test Connect Spotify button, and the game counts as prepared after a few seconds.

If phones cannot reach the game:

- Allow Node.js through Windows Firewall on private networks.
- Check the link uses your Wi-Fi address. If it doesn't, set `$env:HOST_IP="192.168.x.x"` before starting the server.

## Online mode (Proposed)

The same game can run on a hosted server, so you can play at a friend's house without your laptop. Local mode above stays the default.

**Settings on the hosting service** (never in this repo):

| Setting | What it is |
| --- | --- |
| `ONLINE` | `1` |
| `PUBLIC_URL` | The https address of your hosted game, for example `https://music-man.example.com` |
| `HOST_PIN` | A PIN of at least 8 characters. Keep it secret: it opens the music screen |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | From your Spotify developer app |
| `ANTHROPIC_API_KEY` | Your Anthropic key, for the song builder |

The service must run `node server/index.js` (Node 22 or later) and pass its port in `PORT`. It must support WebSockets. No packages need installing.

**One-off Spotify step:** in your Spotify developer app, add `PUBLIC_URL/spotify/callback` to the redirect addresses (verify against current Spotify docs). The GitHub Pages bounce page is not used online.

**On the night:**
1. On a desktop browser with speakers, open the game address and enter the host PIN. Click the sound button, and keep the tab open.
2. On your phone, tap I'll host, then Connect Spotify and sign in with your Premium account.
3. Everyone else scans the QR code. They can be on any network.

Wrong PINs are limited: 5 wrong guesses lock an address out for 15 minutes. Free hosting plans may put the game to sleep when idle, so open the address a few minutes early (verify with your host).

## Tests

```text
npm test
```
