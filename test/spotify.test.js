// spotify.test.js - slice 2: the host's phone sign-in hand-off (M1). No real Spotify calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server/index');

async function boot() {
  const app = createServer({ port: 0, spotifyClientId: 'test-client' });
  const port = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const code = app.link().split('/j/')[1];
  const post = async (name, body, token) => (await fetch(`${base}/api/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-token': token || '' }, body: JSON.stringify(body || {}),
  })).json();
  return { app, base, code, post };
}

test('M1: only the host can start the Spotify sign-in, and it goes through the bounce page', async () => {
  const { app, base, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  const alex = await post('join', { code, name: 'Alex' });
  await post('host', {}, sam.token);

  const refused = await fetch(`${base}/spotify/login?t=${alex.token}`, { redirect: 'manual' });
  assert.equal(refused.status, 403);

  const r = await fetch(`${base}/spotify/login?t=${sam.token}`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  const to = new URL(r.headers.get('location'));
  assert.equal(to.origin, 'https://accounts.spotify.com');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://stefanfletcher.github.io/MusicMan/');
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256');
  // The bounce page reads the laptop's return address from the state.
  const back = JSON.parse(Buffer.from(to.searchParams.get('state').split('.')[0], 'base64url').toString()).r;
  assert.match(back, /^http:\/\/[\d.]+:\d+\/spotify\/callback$/);
  assert.doesNotMatch(to.href, new RegExp(sam.token)); // the player token never goes to Spotify
  await app.close();
});

test('M1: a callback with the wrong state is refused and the host is told', async () => {
  const { app, base, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  await post('host', {}, sam.token);
  await fetch(`${base}/spotify/login?t=${sam.token}`, { redirect: 'manual' });
  const r = await fetch(`${base}/spotify/callback?code=abc&state=forged`, { redirect: 'manual' });
  assert.equal(r.headers.get('location'), `/j/${code}`);
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?token=${sam.token}`);
  const view = await new Promise((res) => { ws.onmessage = (e) => res(JSON.parse(e.data).view); });
  assert.equal(view.spotifyError, 'sign_in_failed');
  assert.equal(view.spotifyConnected, false);
  assert.equal(view.token, undefined);
  ws.close();
  await app.close();
});

test('M13: the laptop player cannot be connected before the host signs in', async () => {
  const { app, base } = await boot();
  const r = await (await fetch(`${base}/api/screen/device`, { method: 'POST', body: '{"deviceId":"x"}' })).json();
  assert.equal(r.reason, 'not_signed_in');
  await app.close();
});

test('M5: the sound check is for the host only and needs Spotify connected', async () => {
  const { app, base, code, post } = await boot();
  const sam = await post('join', { code, name: 'Sam' });
  const alex = await post('join', { code, name: 'Alex' });
  await post('host', {}, sam.token);
  assert.equal((await post('testClip', {}, alex.token)).reason, 'not_host');
  assert.equal((await post('testClip', {}, sam.token)).reason, 'not_connected');
  const r = await (await fetch(`${base}/api/screen/test`, { method: 'POST' })).json(); // laptop button
  assert.equal(r.reason, 'not_connected');
  await app.close();
});

test('D17: Pip is served for the listening screen and is given no song data (D16)', async () => {
  const { app, base } = await boot();
  const r = await fetch(`${base}/pip.js`);
  assert.equal(r.status, 200);
  assert.doesNotMatch(await r.text(), /songYear|songTitle|songArtist|myGap|placements/);
  await app.close();
});
