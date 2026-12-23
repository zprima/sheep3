// Input, drawing and the main loop. Animals live in sim.js, the lesson and the dog's
// decisions in training.js.
(function () {
  'use strict';
  const { fence, clamp } = Sim;
  const T = Training;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const el = (id) => document.getElementById(id);
  const ground = document.createElement('canvas');
  const TAU = Math.PI * 2;
  const LIFT = 0.45;        // screen metres "up" per metre of height

  let scale = 30, ox = 0, oy = 0, dpr = 1;
  let bold = 1, thick = 1;  // guide lines and rails get thicker as the pen gets smaller
  let fitted = 0;
  let home = null, cam = null;                          // how the whole pasture fits, and where the picture is now
  let world = T.create();
  let guides = true, saying = false, touch = false;     // saying: true, or one of the side commands
  let askable = 0;
  const jump = (step) => {
    const same = step === world.lesson.step;
    T.goTo(world, step); eye = null; fit(); el('menu').hidden = true; pause(false); ink.length = 0;
    if (same) closeCard(); else openCard(world.lesson.step);
  };
  // In free practice an instructor can stop everything where it is, guide lines and all, and explain.
  let paused = false;
  function pause(on) {
    paused = on && !!T.LESSONS[world.lesson.step].free; pen.id = null; letGo();
    document.documentElement.classList.toggle('paused', paused);
    el('pausing').textContent = paused ? 'Resume' : 'Pause'; el('draw').hidden = !paused; pick(pen.color);
  }
  const again = () => jump(T.LESSONS[world.lesson.step].free ? 0 : world.lesson.step);
  const dust = [];

  // ---------- input ----------
  // A tap counts for at least MIN_TAP, so one shorter than a frame is never lost.
  const MIN_TAP = 90;
  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const held = new Set(), pressedAt = {};
  const KEYS = { ' ': 'speak', w: 'whip', c: 'comeby', a: 'away' };
  let whipKey = false;
  const two = () => T.LESSONS[world.lesson.step].two;       // Level 2 has a button for every word
  const WORDS = {};
  document.querySelectorAll('#words button').forEach((b) => { WORDS[b.dataset.key.toLowerCase()] = b; });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!e.repeat && /^[1-9]$/.test(e.key)) return jump(e.key - 1);
    if (!el('card').hidden) {
      if (!e.repeat && [' ', 'Enter', 'Escape'].includes(e.key)) { e.preventDefault(); dismiss(); return; }
      if (!['n', 'b'].includes(e.key.toLowerCase())) return;       // the rest may scroll the card
    }
    const key = e.key.toLowerCase(), word = key === ' ' ? 'space' : key;
    if (!e.repeat && key === 'escape') return el('menu').hidden ? openMenu() : closeMenu();
    if (!e.repeat && key === 'g') { guides = !guides; return closeMenu(); }
    if (!e.repeat && key === 'r') return again();                   // after the last lesson, a new session
    if (!el('menu').hidden) return;                                 // its buttons need the other keys
    if (key === 'p') { if (!e.repeat) pause(!paused); return; }
    if (two() && WORDS[word]) {
      e.preventDefault(); WORDS[word].classList.add('down');
      if (!e.repeat) saying = WORDS[word].dataset.word || true;
      return;
    }
    if (KEYS[key]) el(KEYS[key]).classList.add('down');               // the button on the screen goes down too
    if (key === ' ') { e.preventDefault(); if (!e.repeat) saying = true; return; }
    if ('ca'.includes(key) && voiced()) { if (!e.repeat) saying = key === 'c' ? 'Come by' : 'Away'; return; }
    if (key === 'w') { whipKey = true; pressedAt.w = pressedAt.w && e.repeat ? pressedAt.w : performance.now(); return; }
    if (!e.repeat && key === 'n') jump(world.lesson.step + 1);
    if (!e.repeat && key === 'b') jump(world.lesson.step - 1);
    if (!ARROWS.includes(e.key)) return;
    e.preventDefault(); setTouch(false);
    if (!e.repeat) pressedAt[e.key] = performance.now();
    held.add(e.key);
  });
  addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    held.delete(e.key);
    if (key === 'w') whipKey = false;
    if (KEYS[key]) el(KEYS[key]).classList.remove('down');
    WORDS[key === ' ' ? 'space' : key]?.classList.remove('down');
  });
  addEventListener('blur', () => letGo());
  const down = (key) => held.has(key) || performance.now() - pressedAt[key] < MIN_TAP;
  const readInput = () => ({
    x: clamp(down('ArrowRight') - down('ArrowLeft') + stick.x + mouse.pull().x, -1, 1),
    y: clamp(down('ArrowDown') - down('ArrowUp') + stick.y + mouse.pull().y, -1, 1),
    whip: whipKey || performance.now() - pressedAt.w < MIN_TAP,
  });

  // ---------- drawing, while paused ----------
  // Lines lie on the ground, in metres, so they keep their place when the picture moves. They stay when
  // the work goes on, to see whether the dog follows them.
  const INK = { blue: '#1f6bff', red: '#e3312b' };
  const ink = [], pen = { tool: 'blue', color: 'blue', id: null, line: null };      // ink: { color, points: [[x, y], ...] }
  const onGround = (e) => [(e.clientX * dpr - ox) / scale, (e.clientY * dpr - oy) / scale];
  function mark(e) {
    const [x, y] = onGround(e), px = dpr / scale;                      // px: one page pixel in metres
    if (pen.tool !== 'erase') {
      const [lx, ly] = pen.line.points.at(-1);
      if (Math.hypot(x - lx, y - ly) > 2 * px) pen.line.points.push([x, y]);
      return;
    }
    // The eraser takes a whole line, wherever it touches it: from the last place to this one, in small steps.
    const reach = (e.pointerType === 'mouse' ? 10 : 18) * px, [ax, ay] = pen.last, n = Math.ceil(Math.hypot(x - ax, y - ay) / reach) || 1;
    for (let i = 1; i <= n; i++) {
      const qx = ax + ((x - ax) * i) / n, qy = ay + ((y - ay) * i) / n;
      for (let k = ink.length - 1; k >= 0; k--) if (ink[k].points.some((b, j, all) => away(qx, qy, all[j - 1] || b, b) < reach)) ink.splice(k, 1);
    }
    pen.last = [x, y];
  }
  // From a point to the piece of line between a and b.
  function away(x, y, [ax, ay], [bx, by]) {
    const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  }
  // These come first on the canvas, so a finger that draws never walks the handler.
  canvas.addEventListener('pointerdown', (e) => {
    if (!paused) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (pen.id !== null || e.button > 0) return;
    pen.id = e.pointerId; canvas.setPointerCapture(e.pointerId);
    if (pen.tool === 'erase') pen.last = onGround(e);
    else ink.push(pen.line = { color: INK[pen.tool], points: [onGround(e)] });
    mark(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (paused && e.pointerId === pen.id) (e.getCoalescedEvents?.() || [e]).concat(e).forEach(mark); });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, (e) => { if (e.pointerId === pen.id) pen.id = null; });
  }
  const pick = (tool) => {
    pen.tool = tool; if (tool !== 'erase') pen.color = tool;
    document.querySelectorAll('#draw [data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool));
  };
  function drawInk() {
    const px = dpr / scale;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const { color, points } of ink) {
      const [x, y] = points[0];
      if (points.length < 2) { blob(ctx, x, y, 8 * px, 8 * px, 0, '#ffffff'); blob(ctx, x, y, 6 * px, 6 * px, 0, color); continue; }      // a tap leaves a dot
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let i = 1; i < points.length - 1; i++) {
        const [ax, ay] = points[i], [bx, by] = points[i + 1];
        ctx.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
      }
      ctx.lineTo(...points.at(-1));
      for (const [style, width] of [['#ffffff', 8], [color, 5]]) {
        ctx.strokeStyle = style; ctx.lineWidth = width * px; ctx.stroke();
      }
    }
  }

  // ---------- mouse ----------
  // Hold the button down and he walks to the pointer, slowing down as he gets there.
  const mouse = {
    id: null, x: 0, y: 0,
    pull() {
      if (mouse.id === null) return { x: 0, y: 0 };
      const dx = (mouse.x * dpr - ox) / scale - world.handler.x, dy = (mouse.y * dpr - oy) / scale - world.handler.y;
      const far = Math.hypot(dx, dy), pace = far < 0.08 ? 0 : Math.min(1, far / 0.6) / far;
      return { x: dx * pace, y: dy * pace };
    },
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    setTouch(false);
    if (e.button !== 0 || e.ctrlKey) return;                // a right click is not a walk
    canvas.setPointerCapture(e.pointerId);
    Object.assign(mouse, { id: e.pointerId, x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId === mouse.id) Object.assign(mouse, { x: e.clientX, y: e.clientY }); });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, (e) => { if (e.pointerId === mouse.id) mouse.id = null; });
  }

  // ---------- touch ----------
  // Drag anywhere on the pen to walk: the stick appears under the thumb and follows it.
  const REACH = 44, DEAD = 0.18;
  const stick = { id: null, x: 0, y: 0, cx: 0, cy: 0 };
  function setTouch(on) {
    if (on === touch) return;
    touch = on;
    resize();
  }
  function showStick() {
    const s = el('stick'), on = stick.id !== null;
    s.className = on ? 'on' : '';
    s.style.cssText = on ? `left:${stick.cx - 52}px;top:${stick.cy - 52}px;bottom:auto` : '';
    s.firstElementChild.style.transform = on ? `translate(${stick.x * REACH}px,${stick.y * REACH}px)` : '';
  }
  function letGo() {
    Object.assign(stick, { id: null, x: 0, y: 0 });
    held.clear(); whipKey = false; mouse.id = null;
    Object.values(KEYS).forEach((id) => el(id).classList.remove('down'));
    Object.values(WORDS).forEach((b) => b.classList.remove('down'));
    showStick();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault(); setTouch(true);
    if (stick.id !== null) return;
    canvas.setPointerCapture(e.pointerId);
    Object.assign(stick, { id: e.pointerId, x: 0, y: 0, cx: e.clientX, cy: e.clientY });
    showStick();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stick.id) return;
    let dx = e.clientX - stick.cx, dy = e.clientY - stick.cy;
    const far = Math.hypot(dx, dy), over = Math.max(0, far - REACH) / (far || 1);
    stick.cx += dx * over; stick.cy += dy * over;           // the stick trails a thumb that goes past it
    dx = (e.clientX - stick.cx) / REACH; dy = (e.clientY - stick.cy) / REACH;
    const still = Math.hypot(dx, dy) < DEAD;
    stick.x = still ? 0 : dx; stick.y = still ? 0 : dy;
    showStick();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, (e) => {
      if (e.pointerId !== stick.id) return;
      Object.assign(stick, { id: null, x: 0, y: 0 });
      showStick();
    });
  }
  // Buttons act on touch, not on release. A click with no pointer is a keyboard or screen reader.
  function button(b, press, release = () => {}) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); press(); });
    for (const type of ['pointerup', 'pointercancel']) {
      b.addEventListener(type, () => { b.classList.remove('down'); release(); });
    }
    b.addEventListener('mousedown', (e) => e.preventDefault());       // keep the focus off it, so Space stays a command
    b.addEventListener('click', (e) => { if (e.detail === 0) { press(); release(); } });
  }
  button(el('speak'), () => { saying = true; });
  Object.values(WORDS).forEach((b) => button(b, () => { saying = b.dataset.word || true; }));
  // While he waits for a word, both words take the place of the whip and the command button.
  // They wait a moment, so a double tap on “Lie down” does not send him straight off again.
  const voiced = () => !!T.LESSONS[world.lesson.step].voice;
  const askFor = (said) => () => { if (performance.now() - askable > 450) saying = said; };
  button(el('comeby'), askFor('Come by'));
  button(el('away'), askFor('Away'));
  button(el('whip'), () => { whipKey = true; pressedAt.w = performance.now(); }, () => { whipKey = false; });

  button(el('pause'), () => pause(!paused));
  document.querySelectorAll('#draw [data-tool]').forEach((b) => button(b, () => pick(b.dataset.tool)));
  button(el('clear'), () => { ink.length = 0; pick(pen.color); });

  // The menu pauses the game, so the dog does not run on while you read.
  const menu = el('menu');
  T.LESSONS.forEach((L, i) => {
    const part = L.free ? 'Free practice' : L.two ? 'Level 2' : 'Level 1';
    if (part !== menu.dataset.part) {
      const h = document.createElement('h2');
      h.textContent = menu.dataset.part = part;
      menu.firstElementChild.append(h);
    }
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.step = i;
    b.textContent = L.free ? L.title.replace(/^.*: (.)/, (all, c) => c.toUpperCase()) : `${i + 1}. ${L.title}`;
    menu.firstElementChild.append(b);
  });
  function openMenu() {
    menu.querySelector('[data-do=guides]').textContent = guides ? 'Hide guide lines' : 'Show guide lines';
    menu.querySelectorAll('[data-step]').forEach((b, i) => {
      if (i === world.lesson.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    letGo(); menu.hidden = false;
    menu.querySelector('[data-do=resume]').focus({ preventScroll: true });
    const box = menu.firstElementChild, here = menu.querySelector('[aria-current]'); box.scrollTop = 0;
    if (here.offsetTop + here.offsetHeight > box.clientHeight) here.scrollIntoView({ block: 'center' });
  }
  function closeMenu() { menu.hidden = true; }
  el('more').addEventListener('click', openMenu);
  menu.addEventListener('click', (e) => {
    const pick = e.target.dataset.do, step = e.target.dataset.step;
    if (step) return jump(Number(step));
    if (!pick && e.target !== menu) return;
    if (pick === 'key') { menu.hidden = true; return openCard(null); }
    if (pick === 'again') again();
    if (pick === 'guides') guides = !guides;
    menu.hidden = true;
  });
  // Older iPhones zoom and scroll the page in spite of touch-action.
  for (const type of ['gesturestart', 'touchmove']) {
    document.addEventListener(type, (e) => { if (type !== 'touchmove' || !e.target.closest('#card-text, #menu > div')) e.preventDefault(); }, { passive: false });
  }

  // ---------- lesson cards ----------
  // Before a lesson, a card says what it is about, in points short enough to take in at a glance. The menu has one that explains every line. The game waits.
  const svg = (inner) => `<svg viewBox="0 0 44 32" aria-hidden="true" fill="none" stroke-linecap="round">${inner}</svg>`;
  const dash = 'stroke-dasharray="4 4" stroke-linecap="butt"';
  const ICONS = {
    spot: '<circle cx="22" cy="16" r="8" stroke="#fff6cf" stroke-width="2.5"/><circle cx="22" cy="16" r="2.5" fill="#fff6cf"/>',
    line: '<path d="M7 25 36 8" stroke="#fff6cf" stroke-width="2.5"/><circle cx="36" cy="8" r="4.5" fill="#fff6cf" stroke="#26301c" stroke-width="2"/>',
    inner: `<circle cx="22" cy="16" r="12" fill="#ff9a3d66" stroke="#ffb766" stroke-width="2" ${dash}/>`,
    outer: `<path fill="#ffffff40" fill-rule="evenodd" d="M0 0h44v32H0zM22 7a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"/><circle cx="22" cy="16" r="9" stroke="#fff" stroke-width="1.5" ${dash}/>`,
    block: '<path d="M6 13Q12 23 19 25" stroke="#fff6cf" stroke-width="3.5"/><path d="M38 13Q32 23 25 25" stroke="#fff6cf66" stroke-width="3.5"/>',
    arrow: `<path d="M6 22Q18 6 32 12" stroke="#fff" stroke-width="2.5" ${dash}/><path d="M40 17 30 17 34 7z" fill="#fff"/>`,
    clock: '<circle cx="22" cy="16" r="11" stroke="#fff" stroke-width="2"/><path d="M22 9v7l5 3" stroke="#fff" stroke-width="2"/>',
    shoulder: '<path d="M8 22Q22 8 36 22" stroke="#fff6cf" stroke-width="5"/>',
    head: '<path d="M8 22Q22 8 36 22" stroke="#a9d8ff" stroke-width="4"/>',
    back: '<path d="M8 22Q22 8 36 22" stroke="#ffb766" stroke-width="4"/>',
    balance: `<path d="M22 3v26" stroke="#fff6cf" stroke-width="2.5" ${dash}/><circle cx="22" cy="16" r="4" fill="#f5f0e2"/>`,
    eight: `<path d="M22 16C10 4 4 8 4 16s6 12 18 0 18-8 18 0-6 12-18 0" stroke="#fff6cf" stroke-width="2.5" ${dash}/>`,
    push: '<path d="M8 16h18" stroke="#fff6cf" stroke-width="4"/><path d="M38 16 25 8v16z" fill="#fff6cf"/>',
    path: `<path d="M22 29C2 24 4 6 19 5" stroke="#fff" stroke-width="2.5" ${dash}/><path d="M26 5 18 1v8z" fill="#fff"/><circle cx="24" cy="14" r="3" fill="#f5f0e2"/>`,
    home: '<circle cx="22" cy="16" r="8" stroke="#fff6cf" stroke-width="2.5"/><path d="M22 11v5l-1 4" stroke="#fff6cf" stroke-width="2"/>',
    press: '<path d="M6 16h18" stroke="#fff6cf" stroke-width="4"/><path d="M36 16 23 8v16z" fill="#fff6cf"/>',
    beside: `<path d="M16 30V4" stroke="#fff6cf" stroke-width="2.5" ${dash}/><circle cx="16" cy="19" r="3.5" fill="#1d1a19"/><circle cx="29" cy="19" r="6.5" stroke="#fff6cf" stroke-width="2.5"/>`,
    ahead: `<path d="M22 18V2" stroke="#fff6cf" stroke-width="2.5" ${dash}/><circle cx="22" cy="12" r="3.5" fill="#1d1a19"/><circle cx="22" cy="25" r="5" stroke="#fff6cf" stroke-width="2.5"/>`,
    whole: `<circle cx="22" cy="16" r="12" stroke="#fff" stroke-width="2.5" ${dash}/><path d="M22 -1v10l8-5z" fill="#fff"/><circle cx="22" cy="16" r="3" fill="#f5f0e2"/>`,
    blocking: '<path d="M10 24 30 9" stroke="#3b2a1c" stroke-width="3"/><path d="M30 9q8-1 6 11" stroke="#3b2a1c" stroke-width="1.5"/>',
    mark: '<circle cx="22" cy="16" r="7" fill="#f3e3a8" stroke="#26301c" stroke-width="2"/>',
    line2: `<path d="M4 16h26" stroke="#fff6cf" stroke-width="2.5" ${dash}/><path d="M40 16 29 10v12z" fill="#fff6cf"/>`,
    goal: '<circle cx="22" cy="16" r="12" fill="#f3e3a833" stroke="#f3e3a8" stroke-width="2.5"/>',
    tree: '<circle cx="22" cy="16" r="13" stroke="#f3e3a8" stroke-width="2.5"/><circle cx="22" cy="14" r="7" fill="#4f6b36"/><path d="M22 18v6" stroke="#5b4329" stroke-width="3"/>',
    home2: '<circle cx="22" cy="16" r="8" stroke="#fff6cf" stroke-width="2.5"/><path d="M22 11v5l-1 4" stroke="#fff6cf" stroke-width="2"/>',
    square: `<path d="M22 22H36Q36 5 22 5" stroke="#fff" stroke-width="2.5" ${dash}/><path d="M22 14l-4-8h8z" fill="#fff"/><circle cx="22" cy="19" r="3" fill="#f5f0e2"/>`,
    exit: '<path d="M10 6v20M34 6v20" stroke="#7a5a38" stroke-width="4"/><path d="M29 16H16m5-5-5 5 5 5" stroke="#fff6cf" stroke-width="2.5"/>',
  };
  // The text fades out at the bottom while there is more to scroll to.
  const fade = () => { const t = el('card-text'); t.classList.toggle('more', t.scrollHeight - t.scrollTop - t.clientHeight > 4); };
  el('card-text').addEventListener('scroll', fade);
  addEventListener('resize', fade);
  let carded = null, openedAt = 0;            // the lesson whose card has been shown
  function openCard(step, won) {
    const L = T.LESSONS[step];                // no lesson: the key to every line
    if (L) carded = step;
    el('card-won').hidden = !won;
    el('card-won').textContent = L && L.two && !T.LESSONS[step - 1].two ? 'Well done! That was Level 1. Here comes Level 2.' : 'Well done!';
    el('card-title').textContent = !L ? 'What the lines mean' : L.free ? L.title : `${step + 1}. ${L.title}`;
    el('card-why').textContent = L ? L.why : '';
    el('card-why').hidden = !L;
    const strong = (text) => text.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    el('card-points').hidden = !L;
    el('card-points').innerHTML = L ? L.points.map((p) => `<li><span>${strong(p)}</span></li>`).join('') + (L.avoid ? `<li class="avoid"><span>${strong(L.avoid)}</span></li>` : '') : '';
    el('card-marks').innerHTML = L ? '' : Object.keys(T.MARKS).map((k) => `<li>${svg(ICONS[k])}<span>${T.MARKS[k]}</span></li>`).join('');
    el('card-go').textContent = L ? 'Start' : 'Back to the pen';
    letGo(); saying = false;
    openedAt = performance.now();
    el('card').hidden = false; el('card-text').scrollTop = 0; fade();
    el('card-go').focus({ preventScroll: true });
  }
  function closeCard() { el('card').hidden = true; carded = world.lesson.step; }
  // A key or thumb already on its way down must not wipe the card before it is seen.
  function dismiss() { if (performance.now() - openedAt > 400) closeCard(); }
  el('card-go').addEventListener('click', dismiss);

  // ---------- helpers ----------
  function seeded(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function blob(c, x, y, rx, ry, rot, fill) {
    c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    c.fillStyle = fill; c.fill();
  }
  const useWorld = (c) => c.setTransform(scale, 0, 0, scale, ox, oy);

  // The fence line, a little outside or inside it: a circle, or for a field a long loop.
  const field = () => world.pen.long > 0;
  function loop(c, grow = 0, x = 0, y = 0) {
    const { r, long } = world.pen;
    c.beginPath();
    c.arc(x, y - long, r + grow, Math.PI, TAU); c.arc(x, y + long, r + grow, 0, Math.PI);
    c.closePath();
  }

  // ---------- ground (drawn once per resize) ----------
  function drawGround() {
    ground.width = canvas.width; ground.height = canvas.height;
    const g = ground.getContext('2d'), rnd = seeded(7);
    g.fillStyle = '#7f9a5b'; g.fillRect(0, 0, ground.width, ground.height);
    useWorld(g);
    const hw = Math.max(ox, ground.width - ox) / scale, hh = Math.max(oy, ground.height - oy) / scale;
    for (let i = 0; i < 90; i++) {
      blob(g, (rnd() * 2 - 1) * hw, (rnd() * 2 - 1) * hh, 1 + rnd() * 3.5, 0.6 + rnd() * 1.8,
        rnd() * 3, rnd() < 0.5 ? '#8ba76516' : '#6c874c16');
    }
    // Grass inside is grazed short; sheep wear a dirt track along the fence.
    const { r: R, long } = world.pen, wide = field();
    loop(g); g.fillStyle = wide ? '#8ba561' : '#93a567'; g.fill();
    for (let i = 0; i < (wide ? 300 : 520); i++) {
      const a = rnd() * TAU, r = R - 0.2 - Math.pow(rnd(), 1.7) * (wide ? 1.6 : 3.2);
      const slide = long * (rnd() * 2 - 1), end = Math.sign(Math.sin(a)) * long;
      const side = wide && rnd() < 0.35;                    // along a straight side, or round an end
      blob(g, side ? Math.sign(Math.cos(a)) * r : Math.cos(a) * r, side ? slide : Math.sin(a) * r + end, 0.5 + rnd() * 0.9, 0.2 + rnd() * 0.3,
        side ? Math.PI / 2 : a + Math.PI / 2, '#a88f642b');
    }
    for (let i = 0; i < (wide ? 0 : 60); i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 10;
      blob(g, Math.cos(a) * r, Math.sin(a) * r, 0.4 + rnd() * 1.4, 0.3 + rnd() * 0.8, rnd() * 3, '#a88f6418');
    }
    // Grass blades, thin on the worn track and thick outside.
    g.lineCap = 'round';
    const blades = Math.min(9000, Math.round(hw * hh * 4 * 6));
    for (let i = 0; i < blades; i++) {
      const x = (rnd() * 2 - 1) * hw, y = (rnd() * 2 - 1) * hh, gap = fence(world, x, y).gap;
      const inside = gap > 0;
      if (inside && gap < (wide ? 1.2 : 2.6) && rnd() < 0.8) continue;
      const h = inside ? 0.1 + rnd() * 0.1 : 0.18 + rnd() * 0.26;
      g.strokeStyle = rnd() < 0.5 ? '#5f7b4288' : '#b1c27f88';
      g.lineWidth = 0.035;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x, y - h * 0.6, x + (rnd() - 0.35) * h, y - h); g.stroke();
    }
    // Clover flowers outside, where nobody eats them.
    for (let i = 0; i < 130; i++) {
      const x = (rnd() * 2 - 1) * hw, y = (rnd() * 2 - 1) * hh;
      if (fence(world, x, y).gap < -0.7) blob(g, x, y, 0.06, 0.06, 0, rnd() < 0.7 ? '#f3f0e2' : '#d9a8b4');
    }
    // Fence shadow.
    g.strokeStyle = '#3a45252e'; g.lineWidth = 0.09;
    for (const z of [0.4, 0.75, 1.1]) {
      loop(g, 0.1, z * 0.5, z * 0.32); g.stroke();
    }
  }

  // ---------- field fence: wooden posts and rails ----------
  let rails = null;                     // post positions, clockwise from the right-hand side
  function drawRails(front) {
    const { r, long } = world.pen, R = r + 0.1;
    if (!rails) {
      const n = Math.round((Math.PI * R) / 2.6), m = Math.round((2 * long) / 2.6), half = [];
      for (let i = 0; i < n; i++) half.push([Math.cos((i / n) * Math.PI) * R, long + Math.sin((i / n) * Math.PI) * R]);
      for (let i = 0; i < m; i++) half.push([-R, long - (i / m) * 2 * long]);
      rails = [...half, ...half.map(([x, y]) => [-x, -y])];
    }
    ctx.lineCap = 'round';
    const mine = (p) => (p[1] > 0) === front;
    for (const [style, width, dy] of [['#5b4329', 0.14, 0.04], ['#b08a5c', 0.09, 0]]) {
      ctx.strokeStyle = style; ctx.lineWidth = width * thick;
      ctx.beginPath();
      rails.forEach((a, i) => {
        const b = rails[(i + 1) % rails.length];
        if (!mine(a)) return;
        for (const z of [0.55, 1.1]) { ctx.moveTo(a[0], a[1] - z * LIFT + dy); ctx.lineTo(b[0], b[1] - z * LIFT + dy); }
        ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], a[1] - 1.4 * LIFT);
      });
      ctx.stroke();
    }
  }

  // ---------- fence: steel hurdles pinned together ----------
  const PANELS = 28;
  let swing = 0;            // how far the gate is open
  function drawFence(front) {
    if (field()) return drawRails(front);
    const R = world.pen.r + 0.1;
    const from = front ? 0 : PANELS / 2, to = from + PANELS / 2;
    const at = (i) => [Math.cos((i / PANELS) * TAU) * R, Math.sin((i / PANELS) * TAU) * R];
    ctx.lineCap = 'round';
    const start = front ? from : from + 1;           // the gate hangs between posts 14 and 15
    for (const z of [0.3, 0.6, 0.9, 1.2]) {
      const trace = (dy) => {
        ctx.beginPath();
        for (let i = start; i <= to; i++) {
          const [x, y] = at(i);
          if (i === start) ctx.moveTo(x, y - z * LIFT + dy); else ctx.lineTo(x, y - z * LIFT + dy);
        }
        ctx.stroke();
      };
      ctx.strokeStyle = '#6d7674'; ctx.lineWidth = 0.085; trace(0.02);
      ctx.strokeStyle = '#cdd3cf'; ctx.lineWidth = 0.045; trace(-0.01);
    }
    for (let i = from; i <= to; i++) {
      const [x, y] = at(i);
      for (const [style, width] of [['#565f5d', 0.15], ['#b9c0bc', 0.08]]) {
        ctx.strokeStyle = style; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 1.32 * LIFT); ctx.stroke();
      }
    }
    if (front) return;
    // Wooden gate, hinged at the far post. It stands open once he is on the leash.
    const [hx, hy] = at(PANELS / 2 + 1), [lx, ly] = at(PANELS / 2);
    swing += ((world.mind.mode === 'leash' ? 1 : 0) - swing) * 0.08;
    const turn = Math.atan2(ly - hy, lx - hx) + swing * 1.3, len = Math.hypot(lx - hx, ly - hy);
    const gx = hx + Math.cos(turn) * len, gy = hy + Math.sin(turn) * len;
    for (const [style, width, dy] of [['#4f3a24', 0.13, 0.03], ['#a37a4c', 0.08, 0]]) {
      ctx.strokeStyle = style; ctx.lineWidth = width;
      ctx.beginPath();
      for (const z of [0.3, 0.75, 1.2]) { ctx.moveTo(hx, hy - z * LIFT + dy); ctx.lineTo(gx, gy - z * LIFT + dy); }
      ctx.moveTo(hx, hy); ctx.lineTo(hx, hy - 1.45 * LIFT); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy - 1.3 * LIFT);
      ctx.stroke();
    }
  }

  // ---------- animals ----------
  const LOOKS = [
    { face: '#2f2b2a', wool: '#efe8d6', shade: '#c5b99f' },
    { face: '#e9dcc6', wool: '#f5f0e2', shade: '#cfc4ab' },
    { face: '#4a3b33', wool: '#e2d7c0', shade: '#b5a78b' },
  ];
  LOOKS.forEach((look, i) => {
    const rnd = seeded(31 + i);
    look.tufts = [];
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * TAU;
      look.tufts.push([Math.cos(a) * 0.55, Math.sin(a) * 0.33, 0.2 + rnd() * 0.06]);
    }
    look.curls = [];
    for (let k = 0; k < 15; k++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd());
      look.curls.push([Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.32, rnd() * TAU]);
    }
  });

  function legs(gait, speed, points, width, color) {
    const swing = Math.min(1, speed / 4) * 0.24 + (speed > 0.1 ? 0.06 : 0);
    const gallop = speed > 3.5;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    points.forEach(([x, y], i) => {
      const phase = gallop ? (i < 2 ? 0 : Math.PI) + (i % 2) * 0.5 : (i === 0 || i === 3 ? 0 : Math.PI);
      const s = Math.sin(gait + phase) * swing;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s, y * 1.12); ctx.stroke();
      blob(ctx, x + s, y * 1.12, width * 0.6, width * 0.55, 0, color);
    });
  }

  // Draw at a height, facing along +x.
  function pose(b, z, fn) {
    ctx.save();
    ctx.translate(b.x, b.y - z * LIFT); ctx.rotate(b.heading);
    fn(); ctx.restore();
  }

  function drawSheep(s, i) {
    const look = LOOKS[i];
    const bounce = Math.abs(Math.sin(s.gait)) * Math.min(1, s.speed / 5) * 0.16;
    ctx.save();
    ctx.translate(s.x + 0.24, s.y + 0.16); ctx.rotate(s.heading);
    blob(ctx, 0, 0, 0.8, 0.52, 0, '#2e38204d');
    ctx.restore();

    pose(s, 0.1, () => legs(s.gait, s.speed, [[0.38, -0.3], [0.38, 0.3], [-0.38, -0.3], [-0.38, 0.3]], 0.12, look.face));

    const head = () => pose(s, 0.55 - s.headDown * 0.4 + bounce, () => {
      ctx.translate(0.62, 0); ctx.rotate(s.headYaw);
      const chew = s.mode === 'graze' ? Math.sin(world.time * 9 + s.wobble) * 0.02 : 0;
      ctx.translate(0.1 - s.headDown * 0.04 + chew, 0);
      blob(ctx, 0.02, -0.23, 0.08, 0.16, 0.45, look.face);
      blob(ctx, 0.02, 0.23, 0.08, 0.16, -0.45, look.face);
      blob(ctx, 0.14, 0, 0.29, 0.165, 0, look.face);
      blob(ctx, 0.36, 0, 0.09, 0.1, 0, '#1d1a1955');
      for (const side of [-1, 1]) {
        blob(ctx, 0.16, side * 0.125, 0.04, 0.032, 0, '#e8c763');
        blob(ctx, 0.16, side * 0.13, 0.026, 0.014, 0, '#171412');
      }
      blob(ctx, -0.06, 0, 0.13, 0.15, 0, look.wool);
    });
    const body = () => {
      const fleece = (z, size, color) => pose(s, z, () => {
        ctx.scale(size, size);
        blob(ctx, 0, 0, 0.62, 0.42, 0, color);
        for (const [x, y, r] of look.tufts) blob(ctx, x, y, r, r, 0, color);
      });
      fleece(0.45 + bounce, 1, look.shade);
      fleece(0.62 + bounce, 0.9, look.wool);
      pose(s, 0.64 + bounce, () => {
        ctx.strokeStyle = look.shade; ctx.lineWidth = 0.035;
        for (const [x, y, a] of look.curls) {
          ctx.beginPath(); ctx.arc(x, y, 0.07, a, a + 3.4); ctx.stroke();
        }
      });
    };
    // A lowered head sits under the fleece; a raised one sits over it.
    if (s.headDown > 0.5) { head(); body(); } else { body(); head(); }
  }

  function drawDog(d) {
    const BLACK = '#23211f', WHITE = '#f6f2e8';
    const low = d.crouch, run = Math.min(1, d.speed / 6);
    const z = 0.42 - low * 0.26 + Math.abs(Math.sin(d.gait)) * run * 0.12;
    const stretch = 1 + Math.sin(d.gait) * run * 0.07;
    ctx.save();
    ctx.translate(d.x + 0.18 - low * 0.08, d.y + 0.12 - low * 0.05); ctx.rotate(d.heading);
    blob(ctx, 0, 0, 0.66, 0.27, 0, '#2e382055');
    ctx.restore();

    pose(d, 0.08, () => {
      if (low > 0.5) {
        for (const y of [-0.13, 0.13]) {
          ctx.strokeStyle = WHITE; ctx.lineWidth = 0.1; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(0.3, y); ctx.lineTo(0.72, y * 1.15); ctx.stroke();
          blob(ctx, -0.36, y * 1.9, 0.17, 0.09, 0, BLACK);
        }
      } else {
        legs(d.gait, d.speed * 1.2, [[0.34, -0.17], [0.34, 0.17], [-0.38, -0.17], [-0.38, 0.17]], 0.1, WHITE);
      }
    });
    pose(d, z, () => {
      // tail
      const wag = Math.sin(world.time * (world.mind.happy ? 16 : d.speed > 0.5 ? 9 : 3)) * (0.1 + run * 0.06 + (world.mind.happy ? 0.12 : 0));
      ctx.lineCap = 'round';
      ctx.strokeStyle = BLACK; ctx.lineWidth = 0.15;
      ctx.beginPath(); ctx.moveTo(-0.5, 0); ctx.quadraticCurveTo(-0.75, 0, -0.93, wag); ctx.stroke();
      blob(ctx, -0.97, wag * 1.1, 0.1, 0.07, 0, WHITE);
      // body
      ctx.save(); ctx.scale(stretch, 1);
      blob(ctx, -0.32, 0, 0.3, 0.215, 0, BLACK);
      blob(ctx, 0, 0, 0.42, 0.2, 0, BLACK);
      blob(ctx, 0.24, 0, 0.27, 0.225, 0, BLACK);
      blob(ctx, -0.1, -0.06, 0.32, 0.07, 0, '#45413c');
      blob(ctx, 0.38, 0, 0.13, 0.2, 0, WHITE);
      ctx.restore();
      // head
      ctx.translate(0.54 * stretch, 0); ctx.rotate(d.headYaw);
      blob(ctx, 0.12, 0, 0.19, 0.165, 0, BLACK);
      blob(ctx, 0.31, 0, 0.13, 0.075, 0, WHITE);
      blob(ctx, 0.16, 0, 0.16, 0.035, 0, WHITE);
      blob(ctx, 0.425, 0, 0.04, 0.045, 0, '#0f0e0d');
      for (const side of [-1, 1]) {
        blob(ctx, 0.02, side * 0.15, 0.11, 0.065, side * -0.5, '#0f0e0d');
        blob(ctx, 0.2, side * 0.085, 0.026, 0.026, 0, '#d79a3c');
      }
    });
  }

  let whip = 0, whipAt = 0, hand = 1;     // hand: 1 right, -1 left
  function drawHandler(h) {
    const COAT = '#4c6472', COAT_LIT = '#5f7a89', HAT = '#d9c293', SKIN = '#c99b78';
    const stride = Math.sin(h.gait) * Math.min(1, h.speed) * 0.2;
    ctx.save();
    ctx.translate(h.x + 0.42, h.y + 0.28); ctx.rotate(0.58);
    blob(ctx, 0, 0, 0.8, 0.3, 0, '#2e38204d');
    ctx.restore();
    pose(h, 0.05, () => {
      blob(ctx, 0.05 + stride, -0.15, 0.18, 0.09, 0, '#3a2c22');
      blob(ctx, 0.05 - stride, 0.15, 0.18, 0.09, 0, '#3a2c22');
    });
    pose(h, 0.5, () => {
      blob(ctx, stride * 0.5, -0.13, 0.15, 0.13, 0, '#3d4a63');
      blob(ctx, -stride * 0.5, 0.13, 0.15, 0.13, 0, '#3d4a63');
    });
    // Lunge whip: held out over the side being blocked, then behind him while he runs. Upright
    // along the body for everything else: walking in, “lie down”, and letting him bring them.
    const m = world.mind, z = world.zone, down = m.mode === 'down', off = z.offset, plan = two() ? world.plan : null;
    const block = plan ? -(plan.whip || 0) : down && ['Come by', 'Away'].includes(T.word(world)) ? Math.sign(off) : 0;
    const tangent = z.handlerAt + (block * Math.PI) / 2;
    const since = world.time - world.whip.crackAt, out = world.whip.out || since < 0.35;
    const held = plan ? m.mode === 'flank' && plan.shoulder : m.mode === 'flank' && ['shoulder', 'back'].includes(z.part) && !m.checked && !(m.run && (m.run.bad || m.run.turned > 95 * T.DEG));
    // Never at the dog: it is a noise, made out to the side, behind him so the way ahead stays open.
    if (out || held) whipAt = Math.atan2(world.dog.y - h.y, world.dog.x - h.x) + (m.mode === 'flank' ? -m.dir : hand) * 110 * T.DEG;
    else if (block) whipAt = tangent;
    // It is held in the hand on the side it points to, and changes hands while it is down.
    const rel = whipAt - h.heading, side = Math.sin(rel) < -0.2 ? -1 : 1;
    if (whip < 0.12) hand = side;
    whip += (((block || out) && hand === side ? 1 : held && hand === side ? 0.85 : 0) - whip) * (out ? 0.4 : 0.2);
    // The hand, seen from the handler: by the hip at rest, reaching out along the whip otherwise.
    const gx = 0.22 + (Math.cos(rel) * 0.42 - 0.22) * whip, gy = hand * 0.44 + (hand * 0.3 + Math.sin(rel) * 0.42 - hand * 0.44) * whip;
    const lift = (0.8 + 0.25 * whip) * LIFT, c = Math.cos(h.heading), s = Math.sin(h.heading);
    const hx = h.x + c * gx - s * gy, hy = h.y + s * gx + c * gy - lift;
    // The stock: upright along the body at rest, pointing where it is held out to otherwise.
    const ux = Math.cos(whipAt) * whip, uy = Math.sin(whipAt) * whip - 0.5 * (1 - whip);
    const ex = hx + ux * 1.5, ey = hy + uy * 1.5;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = 0.06;
    ctx.beginPath(); ctx.moveTo(hx - ux * 0.18, hy - uy * 0.35); ctx.lineTo(ex, ey); ctx.stroke();
    // The lash, trailing from the tip.
    ctx.lineWidth = 0.03;
    const sway = hand * -s * 0.16 * (1 - whip);
    ctx.beginPath(); ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(ex + ux * 0.7 + sway, ey + 0.1, ex + ux * 0.5 + sway, ey + 0.65); ctx.stroke();
    if (since < 0.3) {                                  // the crack itself
      ctx.globalAlpha = 1 - since / 0.3; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.06;
      const tx = ex + Math.cos(whipAt) * 0.6, ty = ey + Math.sin(whipAt) * 0.6;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU, q = 0.2 + since;
        ctx.beginPath(); ctx.moveTo(tx + Math.cos(a) * q, ty + Math.sin(a) * q);
        ctx.lineTo(tx + Math.cos(a) * (q + 0.3), ty + Math.sin(a) * (q + 0.3)); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    pose(h, 1.05, () => {
      ctx.strokeStyle = COAT; ctx.lineWidth = 0.17;
      ctx.beginPath(); ctx.moveTo(0, -hand * 0.3); ctx.lineTo(0.16, -hand * 0.4); ctx.stroke();
      blob(ctx, 0.2, -hand * 0.42, 0.08, 0.08, 0, SKIN);
    });
    pose(h, 0.8 + 0.25 * whip, () => {
      ctx.strokeStyle = COAT; ctx.lineWidth = 0.17;
      ctx.beginPath(); ctx.moveTo(0, hand * 0.3); ctx.lineTo(gx * 0.8, hand * 0.3 + (gy - hand * 0.3) * 0.8); ctx.stroke();
      blob(ctx, gx, gy, 0.08, 0.08, 0, SKIN);
    });
    pose(h, 1.05, () => {
      blob(ctx, 0, 0, 0.23, 0.4, 0, COAT);
      blob(ctx, -0.03, -0.03, 0.15, 0.32, 0, COAT_LIT);
    });
    pose(h, 1.45, () => {
      blob(ctx, 0.08, 0, 0.17, 0.15, 0, SKIN);
      blob(ctx, 0, 0, 0.32, 0.28, 0, '#b89d6b');
      blob(ctx, -0.01, 0, 0.29, 0.25, 0, HAT);
      blob(ctx, -0.02, 0, 0.17, 0.145, 0, '#7a5a38');
      blob(ctx, -0.03, 0, 0.155, 0.13, 0, '#e6d3a8');
    });
  }

  // ---------- guide lines ----------
  const TINT = { shoulder: '#fff6cf', head: '#a9d8ff', back: '#ffb766', behind: '#fff6cf', none: '#ffffff' };
  let eye = null;           // the flock's centre, smoothed so the rings do not jitter

  function arc(r, a, b, color, width, alpha, dash) {
    ctx.save();
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width * bold; ctx.lineCap = dash ? 'butt' : 'round';
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.arc(eye.x, eye.y, r, Math.min(a, b), Math.max(a, b)); ctx.stroke();
    ctx.restore();
  }
  function arrow(r, from, dir, sweep, color, alpha) {
    const to = from + dir * sweep;
    arc(r, from, to, color, 0.07, alpha, [0.3, 0.22]);
    ctx.save();
    ctx.globalAlpha = alpha; ctx.fillStyle = color;
    ctx.translate(eye.x + Math.cos(to) * r, eye.y + Math.sin(to) * r); ctx.rotate(to + (dir * Math.PI) / 2);
    ctx.beginPath(); ctx.moveTo(0.42, 0); ctx.lineTo(-0.1, 0.22); ctx.lineTo(-0.1, -0.22); ctx.fill();
    ctx.restore();
  }
  // Text at a size in screen pixels, whatever the pen's scale.
  function label(text, x, y, color, alpha, px = 14, weight = 600) {
    ctx.save();
    ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${(px * dpr) / scale}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.strokeStyle = '#26301c'; ctx.lineWidth = (3 * dpr) / scale; ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
    ctx.restore();
  }

  // On the longer outruns he is meant to run without you at his shoulder.
  const onHisOwn = () => {
    const plan = T.LESSONS[world.lesson.step].outrun;
    return !!(world.mind.run && plan && plan[world.lesson.rep].stand > 5);
  };

  function drawGuides(dt) {
    const z = world.zone, m = world.mind, d = world.dog, h = world.handler;
    const k = Math.min(1, 5 * dt);
    if (!eye) eye = { ...z.c };
    eye.x += (z.c.x - eye.x) * k; eye.y += (z.c.y - eye.y) * k;
    if (!guides) return;

    const circle = (x, y) => {
      ctx.save(); ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff6cf'; ctx.lineWidth = 0.07 * bold;
      ctx.beginPath(); ctx.arc(x, y, 0.75 + 0.08 * Math.sin(world.time * 4), 0, TAU); ctx.stroke(); ctx.restore();
    };
    if (m.mode === 'leash') { if (!two()) circle(T.EXIT.x, T.EXIT.y); return; }      // work is over: just the way out

    // The two zones. The inner one warms up when the dog is in it.
    const inside = z.dogOut < T.PRESSURE, far = m.run || z.dogOut > 14 || (two() && !T.LESSONS[world.lesson.step].resets);      // on an outrun, one thing at a time
    ctx.save();
    loop(ctx); ctx.clip();
    ctx.globalAlpha = inside ? 0.16 : 0.07;
    blob(ctx, eye.x, eye.y, T.PRESSURE, T.PRESSURE, 0, inside ? '#ff9a3d' : '#2b3a1c');
    ctx.globalAlpha = 1;
    arc(T.PRESSURE, 0, TAU, inside ? '#ffb766' : '#ffffff', 0.05, inside ? 0.8 : 0.4, [0.18, 0.24]);
    ctx.restore();
    const away = z.dogAt + Math.PI, top = Math.sin(away) < 0 ? -1 : 1;
    const apart = Math.max(0.6, (9 * dpr) / scale);          // the two names never run into each other
    const ty = eye.y + top * (T.PRESSURE + 0.05 - apart), cy = eye.y + top * (T.PRESSURE + 0.05 + apart);
    if (!far && fence(world, eye.x, ty).gap > 1) label('pressure zone', eye.x, ty, '#ffffff', 0.6, 13);
    if (!far && fence(world, eye.x, cy).gap > 1) label('comfort zone', eye.x, cy, '#ffffff', 0.6, 13);

    if (two()) return drawPlan(circle);
    if (T.LESSONS[world.lesson.step].eight) {
      // The path, fainter where he has been, with arrowheads along it and a ring to walk to.
      const gate = world.lesson.gate;
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = '#fff6cf'; ctx.lineWidth = 0.07 * bold;
      for (const [from, to, alpha] of [[0, gate, 0.2], [gate, T.GATES, 0.6]]) {
        ctx.globalAlpha = alpha; ctx.setLineDash([0.35, 0.3]); ctx.beginPath();
        for (let g = from; g <= to; g += 0.25) { const p = T.eight(world, g); ctx.lineTo(p.x, p.y); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (let g = 1.5; g < T.GATES; g += 2) {
        const p = T.eight(world, g), q = T.eight(world, g + 0.05);
        ctx.save();
        ctx.globalAlpha = g < gate ? 0.2 : 0.7;
        ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x)); ctx.scale(bold, bold);
        ctx.beginPath(); ctx.moveTo(0.35, 0); ctx.lineTo(-0.15, 0.22); ctx.lineTo(-0.15, -0.22); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      if (!world.lesson.push && gate < T.GATES) { const p = T.eight(world, gate + 1); circle(p.x, p.y); }
    }

    const said = T.word(world), L = T.LESSONS[world.lesson.step], run = m.run;
    if (L.outrun || m.run) drawOutrun(L);
    const lesson = L.voice && !L.free;
    if (m.mode === 'down' && (L.restless || lesson || (world.lesson.brought && !L.leash))) circle(eye.x + Math.cos(z.dogAt) * 2.9, eye.y + Math.sin(z.dogAt) * 2.9);
    if (world.lesson.push || m.open) {                    // the way he should open out, to twelve o'clock
      const turn = Math.atan2(-Math.sin(z.offset), -Math.cos(z.offset)), side = Math.sign(turn);
      const spot = (a) => {                                 // the fence keeps him in
        const r = Math.max(z.dogOut, 7), x = eye.x + Math.cos(a) * r, y = eye.y + Math.sin(a) * r;
        const f = fence(world, x, y), over = Math.max(0, 1 - f.gap);
        return [x - f.ux * over, y - f.uy * over];
      };
      if (Math.abs(turn) > 0.4) {
        ctx.save();
        ctx.globalAlpha = 0.8; ctx.strokeStyle = ctx.fillStyle = '#ffffff'; ctx.lineWidth = 0.08 * bold; ctx.setLineDash([0.3, 0.22]);
        ctx.beginPath();
        for (let q = 0.15; q <= Math.abs(turn); q += 0.05) ctx.lineTo(...spot(z.dogAt + side * q));
        ctx.stroke();
        const [x, y] = spot(z.dogAt + turn), [bx, by] = spot(z.dogAt + turn - side * 0.05);
        ctx.translate(x, y); ctx.rotate(Math.atan2(y - by, x - bx)); ctx.scale(bold, bold);
        ctx.beginPath(); ctx.moveTo(0.42, 0); ctx.lineTo(-0.1, 0.22); ctx.lineTo(-0.1, -0.22); ctx.fill();
        ctx.restore();
      }
    }
    if (world.lesson.push) {
      // Step this way, facing him, and he gives way.
      const to = Math.atan2(d.y - h.y, d.x - h.x);
      ctx.save();
      ctx.translate(h.x + Math.cos(to) * 0.9, h.y + Math.sin(to) * 0.9); ctx.rotate(to); ctx.scale(bold, bold);
      ctx.globalAlpha = 0.95; ctx.strokeStyle = ctx.fillStyle = '#fff6cf'; ctx.lineWidth = 0.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.6, 0); ctx.lineTo(0.95, 0.38); ctx.lineTo(0.95, -0.38); ctx.fill();
      ctx.restore();
    }

    const color = TINT[z.part], ring = clamp(z.out, 2, 4.2);
    if (m.mode === 'flank' && !onHisOwn()) {
      // Where to stand, as an arc round the sheep: shoulder, with head before and back behind.
      const at = (a) => z.dogAt + a * m.dir, on = (p) => (z.part === p ? 0.95 : 0.4);
      const rear = T.SHOULDER[0] - (world.whip.out ? T.WHIP_REACH : 0);     // the whip lengthens your arm
      arc(ring, at(rear), at(T.SHOULDER[1]), TINT.shoulder, 0.16, on('shoulder'));
      arc(ring, at(T.SHOULDER[1] + 0.09), at(T.SHOULDER[1] + 0.75), TINT.head, 0.09, on('head'));
      arc(ring, at(rear - 0.09), at(rear - 0.75), TINT.back, 0.09, on('back'));
      if (!m.run) arrow(z.dogOut, z.dogAt + m.dir * 0.12, m.dir, 0.6, '#ffffff', 0.5);
    } else if (m.mode === 'down' && z.part !== 'behind' && !L.restless && !L.outrun && !(L.leash && world.lesson.brought)) {
      // Stand on one side and he leaves by the other.
      const side = said ? Math.sign(z.offset) : 0;
      for (const q of [-1, 1]) {
        arc(ring, z.dogAt + q * (L.voice ? T.LEAN : 9 * T.DEG), z.dogAt + q * 55 * T.DEG, TINT.shoulder, 0.12, side === q ? 0.95 : 0.4);
        if (lesson && !said) {                              // both ways are open: name them
          arrow(z.dogOut, z.dogAt - q * 0.12, -q, 0.45, '#ffffff', 0.45);
          const a = z.dogAt - q * 0.5, r = z.dogOut - 0.5 - 0.6 * bold;
          label(q > 0 ? 'away' : 'come by', eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r, '#ffffff', 0.7, 14);
        }
        if (side !== q) continue;
        arrow(z.dogOut, z.dogAt - q * 0.12, -q, 0.6, '#ffffff', 0.8);
        const a = z.dogAt - q * 0.45, r = z.dogOut - 0.5 - 0.6 * bold;
        label(said.toLowerCase(), eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r, '#ffffff', 0.9, 14);
      }
    }

    if (L.outrun && m.mode === 'down' && z.part !== 'behind') {
      return;
    } else if (z.part === 'behind' && !run && !world.lesson.push && !m.open) {
      // The balance line: handler at six o'clock, sheep in the middle, dog at twelve.
      const a = z.handlerAt + Math.PI, r = Math.min(z.dogOut, 14);
      ctx.save();
      ctx.globalAlpha = 0.6; ctx.strokeStyle = '#fff6cf'; ctx.lineWidth = 0.06 * bold; ctx.setLineDash([0.3, 0.22]);
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(eye.x, eye.y);
      ctx.lineTo(eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r); ctx.stroke();
      ctx.restore();
      // Clock numbers beside the line, clear of the figures on it.
      const nx = Math.cos(a + Math.PI / 2) * 0.75 * bold, ny = Math.sin(a + Math.PI / 2) * 0.75 * bold;
      label('12', eye.x + Math.cos(a) * r + nx, eye.y + Math.sin(a) * r + ny, '#fff6cf', 0.9, 14);
      if (!L.outrun) label('6', h.x + nx, h.y + ny, '#fff6cf', 0.9, 14);
    } else if (z.part !== 'none') {
      // Your pressure, and the part of the dog it lands on.
      const along = m.mode === 'down' ? 0.5 : { head: 0.6, shoulder: 0.2, back: -0.45 }[z.part] ?? 0.2;
      const px = d.x + Math.cos(d.heading) * along, py = d.y + Math.sin(d.heading) * along;
      const tint = m.mode === 'down' || L.eight || onHisOwn() ? '#ffffff' : color;
      ctx.save();
      ctx.strokeStyle = tint; ctx.lineWidth = 0.07 * bold; ctx.globalAlpha = 0.65; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(px, py); ctx.stroke();
      ctx.restore();
    }
  }

  // Level 2: whatever the step at hand talks about, and nothing else.
  function drawPlan(circle) {
    const { plan: p, zone: z, mind: m, dog: d, handler: h, lesson: l } = world, L = T.LESSONS[l.step], WORK = LevelTwo.WORK;
    const at = (a, r) => [eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r];
    const keepIn = ([x, y], room = 0.9) => { const f = fence(world, x, y), over = Math.max(0, room - f.gap); return [x - f.ux * over, y - f.uy * over]; };
    const stroke = (points, color, alpha, head = true) => {
      if (points.length < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha; ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 0.08 * bold; ctx.setLineDash([0.4, 0.3]);
      ctx.beginPath(); points.forEach((q) => ctx.lineTo(...q)); ctx.stroke();
      if (head) {
        const [x, y] = points.at(-1), [bx, by] = points.at(-2);
        ctx.translate(x, y); ctx.rotate(Math.atan2(y - by, x - bx)); ctx.scale(bold, bold);
        ctx.beginPath(); ctx.moveTo(0.5, 0); ctx.lineTo(-0.15, 0.27); ctx.lineTo(-0.15, -0.27); ctx.fill();
      }
      ctx.restore();
    };
    const spot = ([x, y]) => {
      ctx.save(); ctx.globalAlpha = 0.95;
      blob(ctx, x, y, 0.42 * bold, 0.42 * bold, 0, '#26301c'); blob(ctx, x, y, (0.3 + 0.03 * Math.sin(world.time * 5)) * bold, (0.3 + 0.03 * Math.sin(world.time * 5)) * bold, 0, '#f3e3a8');
      ctx.restore();
    };
    // The place to take them.
    if (p.goal) {
      ctx.save();
      ctx.beginPath(); ctx.arc(p.goal.x, p.goal.y, L.size, 0, TAU);
      ctx.globalAlpha = 0.18; ctx.fillStyle = '#f3e3a8'; ctx.fill();
      ctx.globalAlpha = 0.95; ctx.strokeStyle = '#f3e3a8'; ctx.lineWidth = 0.1 * bold; ctx.stroke();
      ctx.restore();
      if (m.mode !== 'flank') {                             // where they go if he walks up now
        const a = z.dogAt + Math.PI, from = at(a, 1.8), to = at(a, 1.8 + clamp(Math.hypot(p.goal.x - eye.x, p.goal.y - eye.y) - 1.5, 2.5, 11));
        stroke([[d.x, d.y], at(z.dogAt, 1.8)], '#fff6cf', 0.45, false);
        stroke([from, keepIn(to)], '#fff6cf', 0.85);
      }
      if (p.mark && (m.mode === 'flank' || (p.say && p.say !== 'Walk up' && p.say !== 'Go back'))) spot([p.mark.x, p.mark.y]);
    }
    if (p.spot != null) spot(keepIn(at(p.spot, WORK)));
    // The way he should go: out into the comfort zone, round, and on to twelve o'clock.
    const dir = p.circle || p.path;
    if (dir) {
      const end = p.circle ? (m.mode === 'flank' ? Math.max(0.3, TAU - m.travel) : TAU - 0.25) : (((l.six + Math.PI - z.dogAt) * dir) % TAU + TAU) % TAU;
      const outrun = !!L.runs, r0 = outrun && m.mode === 'flank' ? m.r0 : z.dogOut, gone = outrun && m.mode === 'flank' ? m.travel : 0, points = [];
      const last = L.resets ? Math.min(end, 95 * T.DEG) : outrun ? Math.max(0, Math.PI - gone) : end;
      if (last < Math.PI * 1.4 || p.circle) for (let q = 0; q <= last; q += 0.05) {
        const k = outrun ? clamp((gone + q) / (160 * T.DEG)) : clamp(q / 0.35), s = k * k * (3 - 2 * k);
        const r = r0 + ((outrun ? WORK + 2 : WORK) - r0) * s;
        points.push(keepIn(at(z.dogAt + dir * q, r)));
      }
      stroke(points, '#ffffff', 0.8);
    }
    if (p.shoulder && m.mode === 'flank') {
      const ring = clamp(z.out, 2, 4.2), on = (part) => (z.part === part ? 0.95 : 0.4), a = (q) => z.dogAt + q * m.dir;
      arc(ring, a(T.SHOULDER[0]), a(T.SHOULDER[1]), TINT.shoulder, 0.16, on('shoulder'));
      arc(ring, a(T.SHOULDER[1] + 0.09), a(T.SHOULDER[1] + 0.75), TINT.head, 0.09, on('head'));
      arc(ring, a(T.SHOULDER[0] - 0.09), a(T.SHOULDER[0] - 0.75), TINT.back, 0.09, on('back'));
    }
    // A straight line: him, and the sheep in front of him.
    if (p.line && !p.goal) {
      const a = z.dogAt + Math.PI;
      stroke([[d.x, d.y], at(z.dogAt, 1.6)], '#fff6cf', 0.75, false);
      stroke([at(a, 1.6), keepIn(at(a, 4.2))], '#fff6cf', 0.75);
    }
    // The clock: six where you stand, twelve behind the sheep.
    if (p.clock || p.balance) {
      const six = p.balance ? z.handlerAt : p.spot != null ? Math.PI / 2 : l.six, out = (L.runs ? WORK + 2 : WORK) + 0.55 + 0.75 * bold;
      const names = p.balance ? [] : L.runs || !L.from && p.spot == null ? [[2, '12']] : [[2, '12'], [1, '9'], [3, '3']];
      for (const [q, name] of names) { const [x, y] = keepIn(at(six + (q * Math.PI) / 2, out), 0.7); label(name, x, y, '#fff6cf', 0.95, 15, 700); }
      if (p.balance) stroke([[h.x, h.y], at(z.handlerAt, 1.4)], '#fff6cf', 0.6, false);
      if (p.balance) stroke([at(z.handlerAt + Math.PI, 1.4), at(z.handlerAt + Math.PI, z.dogOut)], '#fff6cf', 0.6, false);
      const place = p.go || h;
      if (!p.balance) label('6', place.x + 0.5 + 0.75 * bold, place.y, '#fff6cf', 0.95, 15, 700);
    }
    // Quick steps at his shoulder: the line of pressure and the way to walk.
    if (p.press) {
      const to = Math.atan2(d.y - h.y, d.x - h.x);
      ctx.save();
      ctx.translate(h.x + Math.cos(to) * 0.9, h.y + Math.sin(to) * 0.9); ctx.rotate(to); ctx.scale(bold, bold);
      ctx.globalAlpha = 0.95; ctx.strokeStyle = ctx.fillStyle = '#fff6cf'; ctx.lineWidth = 0.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.6, 0); ctx.lineTo(0.95, 0.38); ctx.lineTo(0.95, -0.38); ctx.fill();
      ctx.restore();
    } else if (p.go && !p.soft) circle(p.go.x, p.go.y);
  }

  function drawTree(t) {
    ctx.save();
    ctx.globalAlpha = 0.18; blob(ctx, t.x + 0.9, t.y + 0.5, 2, 1.2, 0.3, '#26301c'); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#5b4329'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y - 1.4); ctx.stroke();
    ctx.globalAlpha = 0.93;
    for (const [x, y, r, c] of [[-0.8, -1.9, 1.15, '#4b6735'], [0.8, -1.8, 1.1, '#46612f'], [0, -2.7, 1.3, '#58773e'], [-0.35, -3, 0.65, '#6d8d4e']]) blob(ctx, t.x + x, t.y + y, r, r * 0.85, 0, c);
    ctx.restore();
  }

  // The outrun: where to stand, the line he should run, and the two ends of the clock.
  function drawOutrun(L) {
    const { zone: z, mind: m, lesson: l } = world, said = T.word(world), run = m.run;
    const ringed = (x, y) => {
      ctx.save(); ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff6cf'; ctx.lineWidth = 0.07 * bold;
      ctx.beginPath(); ctx.arc(x, y, 0.75 + 0.08 * Math.sin(world.time * 4), 0, TAU); ctx.stroke(); ctx.restore();
    };
    const idle = m.mode === 'down' && !l.gathered && !l.sent;
    const dir = run ? m.dir : idle && said ? (said === 'Come by' ? 1 : -1) : 0;
    if (dir) {
      const from = run ? run.from : z.dogAt, r0 = run ? run.r0 : z.dogOut, start = run ? Math.max(0, run.turned) : 0;
      ctx.save();
      ctx.globalAlpha = 0.85; ctx.strokeStyle = ctx.fillStyle = '#ffffff'; ctx.lineWidth = 0.09 * bold; ctx.setLineDash([0.5, 0.4]);
      ctx.beginPath();
      let x = 0, y = 0, px = 0, py = 0;
      for (let q = start; q < Math.PI; q += 0.05) {
        const r = T.width(r0, q), a = from + dir * q;
        px = x; py = y; x = eye.x + Math.cos(a) * r; y = eye.y + Math.sin(a) * r;
        const e = fence(world, x, y), over = Math.max(0, 0.8 - e.gap);
        x -= e.ux * over; y -= e.uy * over;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (start < 3) {
        ctx.translate(x, y); ctx.rotate(Math.atan2(y - py, x - px)); ctx.scale(bold, bold);
        ctx.beginPath(); ctx.moveTo(0.5, 0); ctx.lineTo(-0.2, 0.3); ctx.lineTo(-0.2, -0.3); ctx.fill();
      }
      ctx.restore();
    }
    if (!L.outrun) return;
    if (idle) {
      // Where to stand: one ring either side of the line between him and the sheep.
      const { stand, other } = L.outrun[l.rep], beside = stand > 5 ? 1.3 : 1;
      for (const q of [1, -1]) {                            // to his right for come by, to his left for away
        if (other && q === l.lastDir) continue;
        const c = Math.cos(z.dogAt), s = Math.sin(z.dogAt), r = Math.min(stand, z.dogOut - 1);
        const x = eye.x + c * r + s * q * beside, y = eye.y + s * r - c * q * beside;
        ringed(x, y);
        label(q > 0 ? 'come by' : 'away', x + (s * q) * (0.9 + 1.7 * bold), y - (c * q) * (0.9 + 1.7 * bold), '#ffffff', 0.9, 14);
      }
      return;
    }
    if (m.mode === 'down' && !l.gathered) return;
    ringed(T.HOME.x, T.HOME.y);
    label('6 o’clock', T.HOME.x + 1.1 + 1.6 * bold, T.HOME.y, '#fff6cf', 0.9, 14);
    if (run) {
      const a = run.from + Math.PI, r = T.width(run.r0, Math.PI) + 0.6 + 0.6 * bold;
      label('12 o’clock', eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r, '#fff6cf', 0.9, 14);
    }
  }

  // Over the animals: the leash, the pressure point on the dog, and what was said.
  function drawWords() {
    const z = world.zone, m = world.mind, d = world.dog, h = world.handler, said = world.said;
    if (m.mode === 'leash') {
      const nx = d.x + Math.cos(d.heading) * 0.4, ny = d.y + Math.sin(d.heading) * 0.4 - 0.18, hx = h.x, hy = h.y - 0.4;
      ctx.strokeStyle = '#b5442e'; ctx.lineWidth = 0.05 * bold; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo((hx + nx) / 2, (hy + ny) / 2 + 0.35, nx, ny); ctx.stroke();
    }
    if (guides && m.mode === 'flank' && !(two() && !world.plan.shoulder && !world.plan.press) && !onHisOwn() && z.part !== 'none' && z.part !== 'behind') {
      const along = { head: 0.6, shoulder: 0.2, back: -0.45 }[z.part];
      const px = d.x + Math.cos(d.heading) * along, py = d.y + Math.sin(d.heading) * along - 0.2;
      blob(ctx, px, py, 0.17, 0.17, 0, '#26301c'); blob(ctx, px, py, 0.12, 0.12, 0, TINT[z.part]);
      // Name it above or below the dog, on the side the handler is not, and keep it on the screen.
      const side = h.y < d.y ? 1 : -1, room = canvas.width / 2 / scale - 2.4 * bold;
      const lx = clamp(d.x, -room - (ox - canvas.width / 2) / scale, room - (ox - canvas.width / 2) / scale);
      label(z.part === 'back' ? 'back end' : z.part, lx, d.y + side * (0.7 + 0.75 * bold), TINT[z.part], 1, 15);
    }
    const age = said ? world.time - said.at : 9;
    // Spoken words go on the side of the handler away from the dog, so he stays in sight.
    if (age < 1.6) {
      label(said.word === 'Which way?' ? '…' : said.word.replace(/!?$/, '!'), h.x, h.y + (d.y < h.y ? 1.1 * bold : -0.9 - 0.85 * bold), '#ffffff', clamp((1.6 - age) * 2.5), 19, 700);
      if (!said.ok) label('?', d.x, d.y - 1.1, '#ffffff', clamp((1.6 - age) * 2.5), 22, 700);
    }
  }

  // ---------- lesson panel ----------
  const shown = {};
  const put = (id, text) => { if (shown[id] !== text) { shown[id] = text; el(id).textContent = text; } };
  function drawPanel() {
    const l = world.lesson, L = T.LESSONS[l.step];
    put('title', L.free ? L.title : `${l.step + 1}. ${L.title}`);
    const say = T.word(world);
    if (L.two) {
      put('main', say);
      const p = world.plan, next = L.free ? '' : p.say || '';
      if (shown.next !== next + say) {
        shown.next = next + say;
        Object.values(WORDS).forEach((b) => b.classList.toggle('next', !!next && (b.dataset.word || say) === next));
      }
    }
    put('speak', say || T.prompt(world));
    if (shown.off !== !say) { shown.off = !say; el('speak').classList.toggle('off', !say); }
    const ask = T.canAsk(world);
    if (shown.ask !== ask) { shown.ask = ask; if (ask) askable = performance.now(); el('controls').classList.toggle('ask', ask); }
    if (shown.free !== !!L.free) { shown.free = !!L.free; el('pause').hidden = !L.free; document.documentElement.classList.toggle('free', !!L.free); }
    if (shown.ink !== ink.length) { shown.ink = ink.length; el('clear').disabled = !ink.length; }
    put('again', L.free ? 'New session' : 'Repeat lesson');
    put('hint', world.advice.text || T.hint(world));
    el('bar').className = L.laps || L.progress ? '' : 'off';
    el('bar').firstElementChild.style.width = `${Math.round(clamp(l.progress) * 100)}%`;
  }

  // ---------- dust ----------
  function kickDust(b, dt) {
    if (b.speed < 3.5 || Math.random() > dt * b.speed * 3) return;
    dust.push({
      x: b.x - Math.cos(b.heading) * 0.5 + (Math.random() - 0.5) * 0.4,
      y: b.y - Math.sin(b.heading) * 0.5 + (Math.random() - 0.5) * 0.4,
      age: 0, r: 0.1 + Math.random() * 0.12,
    });
  }
  function drawDust(dt) {
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i];
      p.age += dt * 1.6;
      if (p.age >= 1) { dust.splice(i, 1); continue; }
      ctx.globalAlpha = (1 - p.age) * 0.4;
      blob(ctx, p.x, p.y - p.age * 0.3, p.r * (1 + p.age * 2), p.r * (1 + p.age * 2), 0, '#c9b58c');
    }
    ctx.globalAlpha = 1;
  }

  // ---------- frame ----------
  const pad = () => el(two() ? 'words' : 'speak');
  const LONGEST = 'You are out of room. Walk back towards the middle, he will bring them after you.';
  function resize() {
    const W = innerWidth, H = innerHeight, sharp = devicePixelRatio || 1;
    // Phones get their full 3x sharpness as long as that stays cheap to draw.
    dpr = Math.max(Math.min(2, sharp), Math.min(3, sharp, Math.sqrt(4e6 / (W * H))));
    const root = document.documentElement;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    // Safari on the iPhone smooths a canvas that already fits the screen pixel for pixel, which blurs it.
    canvas.style.imageRendering = dpr === sharp && Number.isInteger(sharp) ? 'pixelated' : 'auto';
    const wide = W > H;
    root.classList.toggle('touch', touch);
    root.classList.toggle('wide', wide);
    root.classList.toggle('spoken', !!two()); el('words').hidden = !two();
    // The space there is for the pen, and what has to go in it.
    const need = { x: 2 * (world.pen.r + 0.6), y: 2 * (world.pen.r + world.pen.long + 0.6) };
    const fits = (w, h) => Math.min(w / need.x, h / need.y);
    let room, x = W / 2, y = H / 2, free;                   // free: left, top, right, bottom
    const right = innerWidth - pad().getBoundingClientRect().left + 8;
    const left = parseFloat(getComputedStyle(el('lesson')).left);
    if (wide) {
      // Lesson on the left, buttons on the right, pen between them.
      const full = two() && H < 480 ? 230 : touch ? 320 : 360, panel = clamp(W - H * need.x / need.y - right - left - 8, 176, full);
      root.style.setProperty('--panel', `${panel}px`);
      room = fits(W - right - left - panel - 8, H);
      const half = (room * need.x) / 2;
      x = Math.min(W - right - half, Math.max(W / 2, left + panel + 8 + half));
      free = [left + panel + 8, 0, W - right, H];
    } else {
      // Lesson, pen, controls from top to bottom. The pen is round, so the controls tuck into its corners.
      // Room is kept for the longest hint, so the panel never grows over the pen.
      const hint = el('hint'), now = hint.textContent;
      hint.textContent = LONGEST;
      const top = el('lesson').getBoundingClientRect().bottom + 4;
      hint.textContent = now;
      const floor = (field() && touch && !two() ? el('stick') : pad()).getBoundingClientRect().top + (field() ? -4 : 24);
      room = fits(W, floor - top);
      y = (top + floor) / 2;
      free = [0, top, W, floor];
    }
    scale = Math.max(1, room * dpr);
    ox = dpr * x; oy = dpr * y;
    home = { scale, ox, oy, free: free.map((v) => v * dpr) }; cam = null;
    weigh(); rails = null; fitted = shape();
    drawGround();
  }
  function weigh() {
    bold = clamp((22 * dpr) / scale, 1, field() ? 2.4 : 1.8);
    thick = clamp((16 * dpr) / scale, 1, 1.8);
  }

  // On a phone the big pastures leave everyone very small. There the picture moves in on the work: the
  // sheep and the ring he runs round them, the dog, you, and where you are going. It holds still until
  // something is about to leave it or there is much more room than needed, so it does not swim about.
  const CLOSEST = 12, SMALL = 9;                         // page pixels to a metre
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function follow(dt) {
    if (!eye) cam = null;                                   // a fresh start: be there at once
    if (!two() || home.scale >= SMALL * dpr || calm.matches) {
      ({ scale, ox, oy } = home); cam = null; return weigh();
    }
    const [x0, top, x1, y1] = home.free, y0 = top + (T.LESSONS[world.lesson.step].free && top ? 56 * dpr : 0);      // the pause button
    const plan = world.plan || {}, c = world.zone.c, ring = LevelTwo.WORK + 1.5;
    let l = c.x - ring, r = c.x + ring, t = c.y - ring, b = c.y + ring;
    const keep = (o, m) => { if (o) { l = Math.min(l, o.x - m); r = Math.max(r, o.x + m); t = Math.min(t, o.y - m); b = Math.max(b, o.y + m); } };
    movers().forEach((o) => keep(o, 1.5)); keep(plan.go, 1.5); keep(plan.mark, 1.5);
    keep(plan.goal, T.LESSONS[world.lesson.step].size + 1);
    // Nothing beyond the fence needs showing.
    const R = world.pen.r + 0.6, far = R + world.pen.long;
    l = Math.max(l, -R); r = Math.min(r, R); t = Math.max(t, -far); b = Math.min(b, far);
    const size = clamp(Math.min((x1 - x0) / (r - l + 3), (y1 - y0) / (b - t + 3)), home.scale, CLOSEST * dpr);
    const w = (x1 - x0) / size / 2, h = (y1 - y0) / size / 2;
    const want = { size, x: clamp((l + r) / 2, Math.min(0, w - R), Math.max(0, R - w)), y: clamp((t + b) / 2, Math.min(0, h - far), Math.max(0, far - h)) };
    if (!cam) cam = { ...want, to: want, vx: 0, vy: 0, vs: 0 };
    const to = cam.to, tw = (x1 - x0) / to.size / 2 + 0.01, th = (y1 - y0) / to.size / 2 + 0.01;
    const leaving = l < to.x - tw || r > to.x + tw || t < to.y - th || b > to.y + th;
    if (leaving || want.size > to.size * 1.25) cam.to = want;
    const pull = 3, move = (at, v, goal) => { cam[v] += ((goal - cam[at]) * pull * pull - 2 * pull * cam[v]) * dt; cam[at] += cam[v] * dt; };
    move('x', 'vx', cam.to.x); move('y', 'vy', cam.to.y); move('size', 'vs', cam.to.size);
    scale = Math.max(home.scale, cam.size);
    ox = (x0 + x1) / 2 - cam.x * scale; oy = (y0 + y1) / 2 - cam.y * scale;
    weigh();
  }
  // The pen and the field are different sizes.
  const shape = () => `${world.pen.long} ${!!two()}`;
  function fit() { if (fitted !== shape()) { eye = null; resize(); } }
  addEventListener('resize', resize);
  touch = matchMedia('(pointer: coarse)').matches;
  resize();

  let veil = 0;
  function draw(dt) {
    follow(dt);
    const k = scale / home.scale;
    ctx.setTransform(k, 0, 0, k, ox - home.ox * k, oy - home.oy * k);
    ctx.drawImage(ground, 0, 0);
    useWorld(ctx);
    drawFence(false);
    drawGuides(dt);
    drawInk();
    drawDust(dt);
    const cast = world.sheep.map((s, i) => ({ at: s, go: () => drawSheep(s, i) }));
    cast.push({ at: world.dog, go: () => drawDog(world.dog) });
    if (T.LESSONS[world.lesson.step].trees) LevelTwo.TREES.forEach((t) => cast.push({ at: t, go: () => drawTree(t) }));
    cast.push({ at: world.handler, go: () => drawHandler(world.handler) });
    // On a small screen everyone is drawn a little over life size, to stay readable.
    const big = 1 + (bold - 1) * 0.35;
    cast.sort((a, b) => a.at.y - b.at.y).forEach(({ at, go }) => {
      ctx.save();
      ctx.translate(at.x, at.y); ctx.scale(big, big); ctx.translate(-at.x, -at.y);
      go();
      ctx.restore();
    });
    drawFence(true);
    drawWords();
    // A short blink while everyone goes back to their places.
    if (veil > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = Math.min(1, veil * 1.4); ctx.fillStyle = '#7f9a5b'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1; veil -= dt * 1.6;
    }
  }

  // The world moves in steps of 1/60 s, and a screen's frames never fall quite in time with them: some
  // frames get no step and some get two. So everyone is drawn part of the way from the step before to
  // the last one, and their movement stays even on any screen.
  const DT = 1 / 60;
  const movers = () => [world.dog, world.handler, ...world.sheep];
  let was = new Map();                        // where everyone was one step ago
  const remember = () => { was = new Map(movers().map((b) => [b, { x: b.x, y: b.y, heading: b.heading, gait: b.gait }])); };
  function between(part, go) {
    const now = [], zone = world.zone;
    for (const b of movers()) {
      const a = was.get(b);
      if (!a || Math.hypot(b.x - a.x, b.y - a.y) > 0.5) continue;      // put somewhere else, not walked there
      const { x, y, heading, gait } = b, turn = heading - a.heading;
      now.push([b, { x, y, heading, gait }]);
      b.x = a.x + (x - a.x) * part; b.y = a.y + (y - a.y) * part; b.gait = a.gait + (gait - a.gait) * part;
      b.heading = a.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * part;
    }
    if (now.length) world.zone = T.read(world);
    go();
    for (const [b, own] of now) Object.assign(b, own);
    world.zone = zone;
  }

  let last = performance.now(), bank = 0, faded;
  function frame(now) {
    const dt = paused ? 0 : clamp((now - last) / 1000, 0, 0.1);
    last = now; bank += dt;
    fit();
    if (world.reset !== faded) { faded = world.reset; veil = 1; eye = null; }
    // A finished lesson gets a moment to sink in, then the card for the next one.
    const l = world.lesson;
    if (l.step !== carded && menu.hidden && !(world.time - l.wonAt < 0.8)) {
      eye = field() ? null : eye;                           // a fresh start
      openCard(l.step, carded !== null);
    }
    if (paused) saying = false;
    else if (!menu.hidden || !el('card').hidden) { bank = 0; saying = false; was.clear(); }
    const input = readInput();
    while (bank >= DT) { remember(); T.step(world, input, saying, DT); saying = false; bank -= DT; }
    kickDust(world.dog, dt);
    world.sheep.forEach((s) => kickDust(s, dt));
    between(bank / DT, () => draw(dt));
    drawPanel();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  globalThis.game = {
    get world() { return world; },
    get view() { return { x: ox / dpr, y: oy / dpr, r: ((world.pen.r + 0.2) * scale) / dpr, m: scale / dpr }; },   // the pen, in page pixels
  };   // handy in the console
})();
