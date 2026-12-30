// common.js - helpers shared by the phone and laptop pages.

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Opens a WebSocket and reopens it after drops (N8, N10).
function live(query, onMessage) {
  let delay = 500;
  let stopped = false;
  let ws = null;
  function open() {
    if (stopped) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws?${query}`);
    ws.onopen = () => { delay = 500; };
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = () => { setTimeout(open, delay); delay = Math.min(delay * 2, 5000); };
  }
  open();
  return { stop() { stopped = true; if (ws) ws.close(); } };
}

async function api(name, body, token) {
  const res = await fetch('/api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-token': token || '' },
    body: JSON.stringify(body || {}),
  });
  try { return await res.json(); } catch { return { ok: false, reason: 'network' }; }
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window: rejoin falls back to a new join */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

// D4: only players who just arrived get the pop-in animation.
const seenPlayers = new Set();
function isNew(id) { const fresh = !seenPlayers.has(id); seenPlayers.add(id); return fresh; }

// ---- Countdown ring (D12, D13, D14) ----
// The server sends each deadline and its own clock, so every device reaches zero together.
let clockSkew = 0;
function syncClock(serverNow) { if (serverNow) clockSkew = serverNow - Date.now(); }

function ring(endsAt, total, size = 56) {
  const t = total || 10;
  return `<div class="ring" role="timer" style="width:${size}px;height:${size}px" data-ends="${endsAt || ''}" data-total="${t}">
    <svg width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="24" fill="none" stroke="#262A40" stroke-width="5"></circle>
      <circle class="arc" cx="28" cy="28" r="24" fill="none" stroke="#FF3DA8" stroke-width="5" stroke-linecap="round"
        stroke-dasharray="150.8" stroke-dashoffset="0" transform="rotate(-90 28 28)"></circle>
    </svg>
    <span class="num" style="font-size:${Math.round(size / 3)}px">${t}</span>
  </div>`;
}

function tickRings() {
  document.querySelectorAll('.ring').forEach((el) => {
    const ends = Number(el.dataset.ends);
    const total = Number(el.dataset.total) || 10;
    if (!ends) return; // waiting for the server to start the clock: stays full
    const left = Math.max(0, Math.ceil((ends - (Date.now() + clockSkew)) / 1000));
    el.querySelector('.arc').setAttribute('stroke-dashoffset', (150.8 * (1 - left / total)).toFixed(1)); // equal share each second
    el.querySelector('.num').textContent = left;
    el.setAttribute('aria-label', left + ' seconds left');
    el.classList.toggle('warn', left <= 5); // D13: colour and pulse in the last 5 seconds
  });
}
setInterval(tickRings, 100);
