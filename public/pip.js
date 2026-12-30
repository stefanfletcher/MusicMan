// pip.js (browser) - Pip the frog on the listening screen (D15, D17). Proposed.
// Pip lives outside the page's main area, so screen updates never reset him.
// He is given nothing about the song or the answer (D16, N2).
const Pip = (() => {
  const SVG = '<svg viewBox="0 0 120 112" aria-hidden="true"><path d="M14 46 Q60 -12 106 46" fill="none" stroke="#FF3DA8" stroke-width="6" stroke-linecap="round"/><ellipse cx="60" cy="72" rx="50" ry="36" fill="#5BD66B" stroke="#2E9E4A" stroke-width="3"/><circle cx="35" cy="38" r="22" fill="#5BD66B" stroke="#2E9E4A" stroke-width="3"/><circle cx="85" cy="38" r="22" fill="#5BD66B" stroke="#2E9E4A" stroke-width="3"/><ellipse cx="60" cy="94" rx="27" ry="12" fill="#C8F5A8"/><circle cx="35" cy="38" r="16" fill="#fff"/><circle cx="85" cy="38" r="16" fill="#fff"/><ellipse cx="37" cy="40" rx="10" ry="12" fill="#1A1030"/><ellipse cx="83" cy="40" rx="10" ry="12" fill="#1A1030"/><circle cx="33" cy="34" r="4" fill="#fff"/><circle cx="79" cy="34" r="4" fill="#fff"/><ellipse cx="25" cy="74" rx="8" ry="4" fill="#FF8FB8" opacity="0.8"/><ellipse cx="95" cy="74" rx="8" ry="4" fill="#FF8FB8" opacity="0.8"/><path d="M48 78 Q60 88 72 78" fill="none" stroke="#1A1030" stroke-width="3" stroke-linecap="round"/><rect x="4" y="40" width="15" height="24" rx="7" fill="#22E4FF"/><rect x="101" y="40" width="15" height="24" rx="7" fill="#22E4FF"/></svg>';
  const OUCH = ['Oof!', "Hey, I'm listening!", 'Mind the headphones!', 'Squish!', 'Rude.', 'I felt that.'];
  const HOP_MS = 520;
  const SQUASH_MS = 1800; // how long Pip takes to puff back to normal

  let el = null, bubble = null, timer = null, active = false;
  let x = 0, dir = 1, busy = false, lastOuch = '';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function build() {
    el = document.createElement('button');
    el.type = 'button';
    el.className = 'pip hidden';
    el.setAttribute('aria-label', 'Pip the frog. Tap to squash him.');
    el.innerHTML = `<span class="pip-face"><span class="pip-body">${SVG}</span></span><span class="pip-say" role="status"></span>`;
    bubble = el.querySelector('.pip-say');
    el.onclick = squash;
    document.body.appendChild(el);
  }

  const width = () => el.offsetWidth || 90;
  const room = () => Math.max(8, window.innerWidth - width() - 60); // leaves space for his speech bubble
  function place() { el.style.transform = `translateX(${x}px)`; el.classList.toggle('left', dir < 0); }

  function later(fn, min, max) { clearTimeout(timer); timer = setTimeout(fn, min + Math.random() * (max - min)); }

  function hop() {
    if (!active) return;
    if (!busy && !reduced()) {
      const step = 40 + Math.random() * 60;
      if (x + dir * step > room() || x + dir * step < 8) dir = -dir; // turn round at the edges
      if (Math.random() < 0.15) dir = -dir;                           // and now and then on a whim
      x = Math.min(room(), Math.max(8, x + dir * step));
      el.classList.remove('hopping'); void el.offsetWidth; el.classList.add('hopping');
      place();
    }
    later(hop, 900, 2600); // from time to time
  }

  function squash() {
    if (!active || busy) return;
    busy = true;
    el.classList.remove('hopping', 'recovering');
    el.classList.add('squashed');
    const choices = OUCH.filter((l) => l !== lastOuch);
    lastOuch = choices[Math.floor(Math.random() * choices.length)];
    bubble.textContent = lastOuch;
    el.classList.add('talking');
    if (navigator.vibrate) navigator.vibrate(30); // D6: a small buzz where supported
    setTimeout(() => { el.classList.remove('squashed'); el.classList.add('recovering'); }, 250);
    setTimeout(() => { el.classList.remove('recovering', 'talking'); busy = false; later(hop, 400, 900); }, 250 + SQUASH_MS);
  }

  function setActive(on) {
    if (!el) build();
    if (on === active) return;
    active = on;
    clearTimeout(timer);
    if (on) {
      busy = false; dir = 1;
      x = 8 + Math.random() * room() * 0.4;
      el.classList.remove('squashed', 'recovering', 'talking', 'hopping');
      place();
      el.classList.remove('hidden');
      later(hop, 600, 1500);
    } else {
      el.classList.add('hidden');
    }
  }

  // ---- D15, D16: Pip pops up during timeline placement, in about half of rounds ----
  // Taps pass through him, and he sits clear of the ring and Lock in.
  let pop = null, popTimers = [], tlKey = null, tlOn = false, reacted = false, lastLine = '';

  function buildPop() {
    pop = document.createElement('div');
    pop.className = 'pip-pop hidden';
    pop.setAttribute('role', 'status');
    pop.innerHTML = `<span class="pip-pop-frog">${SVG}</span><span class="pip-pop-say"></span>`;
    document.body.appendChild(pop);
  }

  function showPop(ms) {
    if (!pop) buildPop();
    if (!tlOn) return;
    lastLine = Frog.pickLine(lastLine);
    pop.querySelector('.pip-pop-say').textContent = lastLine;
    pop.classList.remove('hidden', 'leaving'); void pop.offsetWidth; pop.classList.add('in');
    popTimers.push(setTimeout(() => { pop.classList.add('leaving'); }, ms - 250));
    popTimers.push(setTimeout(() => { pop.classList.add('hidden'); pop.classList.remove('in', 'leaving'); }, ms));
  }

  function hidePop() {
    popTimers.forEach(clearTimeout); popTimers = [];
    if (pop) { pop.classList.add('hidden'); pop.classList.remove('in', 'leaving'); }
  }

  // on: this phone is placing right now. key: one value per round. endsAt and total: the round's clock.
  function timeline(on, key, endsAt, total) {
    if (!on) { tlOn = false; hidePop(); return; }
    if (key === tlKey) { tlOn = true; return; }
    hidePop();
    tlKey = key; tlOn = true; reacted = false;
    const plan = Frog.planRound(); // each phone decides for itself, so Pip shows at different times
    if (plan && endsAt && total) {
      const startedAt = endsAt - total * 1000 - (typeof clockSkew === 'number' ? clockSkew : 0);
      const wait = startedAt + plan.atMs - Date.now();
      if (wait > 0) popTimers.push(setTimeout(() => showPop(plan.showMs), wait));
    }
  }

  // D15: now and then Pip reacts once when the song is first placed.
  function react() {
    if (reacted || !tlOn) return;
    reacted = true;
    if (Math.random() < 0.5 && (!pop || pop.classList.contains('hidden'))) showPop(2500);
  }

  return { setActive, timeline, react, HOP_MS, SQUASH_MS };
})();
