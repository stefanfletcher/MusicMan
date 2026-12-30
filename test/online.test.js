// online.test.js - online mode (O1 to O10, Proposed 30 December 2026). No real Spotify calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server/index');

const PIN = 'correct-horse';

async function boot(extra = {}) {
  const app = createServer({
    port: 0, spotifyClientId: 'test-client', online: true, publicUrl: 'https://music.example.com', hostPin: PIN, ...extra,
  });
  const port = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  return { app, base };
}
const login = (base, pin, ip) => fetch(`${base}/api/screen/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip || '203.0.113.9' }, body: JSON.stringify({ pin }),
});

test('O2: online mode refuses to start without a secure address or a strong PIN', () => {
  assert.throws(() => createServer({ port: 0, online: true, hostPin: PIN }), /PUBLIC_URL/);
  assert.throws(() => createServer({ port: 0, online: true, publicUrl: 'http://music.example.com', hostPin: PIN }), /PUBLIC_URL/);
  assert.throws(() => createServer({ port: 0, online: true, publicUrl: 'https://music.example.com', hostPin: 'short' }), /HOST_PIN/);
});

test('O3: the join link uses the public address', async () => {
  const { app } = await boot();
  assert.match(app.link(), /^https:\/\/music\.example\.com\/j\/[\w-]{16,}$/);
  await app.close();
});

test('O4: without the PIN the music screen and every host-only address are refused', async () => {
  const { app, base } = await boot();
  const home = await fetch(base + '/');
  const html = await home.text();
  assert.match(html, /Host PIN/);
  assert.doesNotMatch(html, /qrcode|id="sound"/i);
  for (const [method, path] of [['POST', '/api/new-game'], ['POST', '/api/screen/token'], ['POST', '/api/screen/test'], ['POST', '/api/screen/device']]) {
    const r = await fetch(base + path, { method });
    assert.equal(r.status, 403, `${method} ${path}`);
  }
  assert.equal((await login(base, 'wrong-pin-here')).status, 401);
  await app.close();
});

test('O4: the right PIN opens a 12 hour session in a safe cookie, and unlocks the screen', async () => {
  const { app, base } = await boot();
  const r = await login(base, PIN);
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=43200/);
  assert.doesNotMatch(cookie, new RegExp(PIN));
  const jar = cookie.split(';')[0];
  const screen = await fetch(base + '/', { headers: { cookie: jar } });
  assert.match(await screen.text(), /id="sound"|music\.js/);
  const ng = await fetch(base + '/api/new-game', { method: 'POST', headers: { cookie: jar } });
  assert.equal(ng.status, 200);
  assert.equal(screen.headers.get('x-frame-options'), 'DENY'); // O9
  assert.equal(screen.headers.get('x-content-type-options'), 'nosniff');
  await app.close();
});

test('O5: 5 wrong PINs lock that address out, even for the right PIN, and others are not affected', async () => {
  const { app, base } = await boot();
  for (let i = 0; i < 5; i++) assert.equal((await login(base, 'wrong-guess-' + i, '198.51.100.7')).status, 401);
  assert.equal((await login(base, PIN, '198.51.100.7')).status, 429);
  assert.equal((await login(base, PIN, '198.51.100.8')).status, 200);
  await app.close();
});

test('O5: 30 wrong guesses from many addresses lock the PIN page for everyone', async () => {
  const { app, base } = await boot();
  for (let i = 0; i < 30; i++) await login(base, 'nope-nope-' + i, `192.0.2.${i + 1}`);
  assert.equal((await login(base, PIN, '192.0.2.200')).status, 429);
  await app.close();
});

test('O6: Spotify returns straight to the public address, not the bounce page', async () => {
  const { app, base } = await boot();
  const code = app.link().split('/j/')[1];
  const post = async (name, body, token) => (await fetch(`${base}/api/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-token': token || '' }, body: JSON.stringify(body || {}),
  })).json();
  const sam = await post('join', { code, name: 'Sam' });
  await post('host', {}, sam.token);
  const r = await fetch(`${base}/spotify/login?t=${sam.token}`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  const to = new URL(r.headers.get('location'));
  assert.equal(to.searchParams.get('redirect_uri'), 'https://music.example.com/spotify/callback');
  await app.close();
});

test('O7: join limits use the last forwarded address, not the proxy', async () => {
  const { app, base } = await boot();
  const code = app.link().split('/j/')[1];
  const join = (ip, n) => fetch(`${base}/api/join`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.9.9.9, ${ip}` }, body: JSON.stringify({ code, name: 'P' + n }),
  });
  let last;
  for (let i = 0; i < 21; i++) last = await join('203.0.113.50', i);
  assert.equal(last.status, 429);
  assert.equal((await join('203.0.113.51', 99)).status, 200); // a different visitor is not limited
  await app.close();
});

test('Local mode is unchanged: no PIN page, no login route, and the screen is the laptop only', async () => {
  const app = createServer({ port: 0 });
  const port = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.doesNotMatch(await home.text(), /Host PIN/);
  assert.equal((await login(base, PIN)).status, 404);
  assert.match(app.link(), /^http:\/\/[\d.]+:\d+\/j\//);
  await app.close();
});
