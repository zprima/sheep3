// Input, drawing and the main loop. Animals live in sim.js, the lesson and the dog's
// decisions in training.js.
(function () {
  'use strict';
  const { PEN, clamp } = Sim;
  const T = Training;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const el = (id) => document.getElementById(id);
  const ground = document.createElement('canvas');
  const TAU = Math.PI * 2;
  const LIFT = 0.45;        // screen metres "up" per metre of height

  let scale = 30, ox = 0, oy = 0, dpr = 1;
  let world = T.create();
  let guides = true, saying = false;
  const jump = (step) => { T.goTo(world, step); eye = null; };
  const dust = [];

  // ---------- input ----------
  // A tap counts for at least MIN_TAP, so one shorter than a frame is never lost.
  const MIN_TAP = 90;
  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const held = new Set(), pressedAt = {};
  let whipKey = false;
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) saying = true; return; }
    if (e.key.toLowerCase() === 'w') { whipKey = true; pressedAt.w = pressedAt.w && e.repeat ? pressedAt.w : performance.now(); return; }
    if (!e.repeat && e.key.toLowerCase() === 'g') guides = !guides;
    if (!e.repeat && e.key.toLowerCase() === 'r') {                   // this lesson again; after the last, a new session
      jump(world.lesson.step === T.LESSONS.length - 1 ? 0 : world.lesson.step);
    }
    if (!e.repeat && e.key.toLowerCase() === 'n') jump(world.lesson.step + 1);
    if (!e.repeat && e.key.toLowerCase() === 'b') jump(world.lesson.step - 1);
    if (!ARROWS.includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) pressedAt[e.key] = performance.now();
    held.add(e.key);
  });
  addEventListener('keyup', (e) => { held.delete(e.key); if (e.key.toLowerCase() === 'w') whipKey = false; });
  addEventListener('blur', () => { held.clear(); whipKey = false; });
  const down = (key) => held.has(key) || performance.now() - pressedAt[key] < MIN_TAP;
  const readInput = () => ({
    x: down('ArrowRight') - down('ArrowLeft'),
    y: down('ArrowDown') - down('ArrowUp'),
    whip: whipKey || performance.now() - pressedAt.w < MIN_TAP,
  });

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
    blob(g, 0, 0, PEN, PEN, 0, '#93a567');
    for (let i = 0; i < 520; i++) {
      const a = rnd() * TAU, r = PEN - 0.2 - Math.pow(rnd(), 1.7) * 3.2;
      blob(g, Math.cos(a) * r, Math.sin(a) * r, 0.5 + rnd() * 0.9, 0.2 + rnd() * 0.3,
        a + Math.PI / 2, '#a88f642b');
    }
    for (let i = 0; i < 60; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 10;
      blob(g, Math.cos(a) * r, Math.sin(a) * r, 0.4 + rnd() * 1.4, 0.3 + rnd() * 0.8, rnd() * 3, '#a88f6418');
    }
    // Grass blades, thin on the worn track and thick outside.
    g.lineCap = 'round';
    const blades = Math.min(9000, Math.round(hw * hh * 4 * 6));
    for (let i = 0; i < blades; i++) {
      const x = (rnd() * 2 - 1) * hw, y = (rnd() * 2 - 1) * hh, r = Math.hypot(x, y);
      const inside = r < PEN;
      if (inside && r > PEN - 2.6 && rnd() < 0.8) continue;
      const h = inside ? 0.1 + rnd() * 0.1 : 0.18 + rnd() * 0.26;
      g.strokeStyle = rnd() < 0.5 ? '#5f7b4288' : '#b1c27f88';
      g.lineWidth = 0.035;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x, y - h * 0.6, x + (rnd() - 0.35) * h, y - h); g.stroke();
    }
    // Clover flowers outside, where nobody eats them.
    for (let i = 0; i < 130; i++) {
      const x = (rnd() * 2 - 1) * hw, y = (rnd() * 2 - 1) * hh;
      if (Math.hypot(x, y) > PEN + 0.7) blob(g, x, y, 0.06, 0.06, 0, rnd() < 0.7 ? '#f3f0e2' : '#d9a8b4');
    }
    // Fence shadow.
    g.strokeStyle = '#3a45252e'; g.lineWidth = 0.09;
    for (const z of [0.4, 0.75, 1.1]) {
      g.beginPath(); g.arc(z * 0.5, z * 0.32, PEN + 0.1, 0, TAU); g.stroke();
    }
  }

  // ---------- fence: steel hurdles pinned together ----------
  const PANELS = 28;
  function drawFence(front) {
    const R = PEN + 0.1;
    const from = front ? 0 : PANELS / 2, to = from + PANELS / 2;
    const at = (i) => [Math.cos((i / PANELS) * TAU) * R, Math.sin((i / PANELS) * TAU) * R];
    ctx.lineCap = 'round';
    for (const z of [0.3, 0.6, 0.9, 1.2]) {
      const trace = (dy) => {
        ctx.beginPath();
        for (let i = from; i <= to; i++) {
          const [x, y] = at(i);
          if (i === from) ctx.moveTo(x, y - z * LIFT + dy); else ctx.lineTo(x, y - z * LIFT + dy);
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
      const wag = Math.sin(world.time * (d.speed > 0.5 ? 9 : 3)) * (0.1 + run * 0.06);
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

  let whip = 0, whipAt = 0;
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
    // Lunge whip: upright when neutral, held out over the side being blocked.
    const down = world.mind.mode === 'down', off = world.zone.offset;
    const block = down && T.word(world) && world.zone.part !== 'behind' ? Math.sign(off) : 0;
    const tangent = world.zone.handlerAt + (block * Math.PI) / 2;
    const since = world.time - world.whip.crackAt, out = world.whip.out || since < 0.35;
    whip += ((block || out ? 1 : 0) - whip) * (out ? 0.4 : 0.15);
    if (out) whipAt = Math.atan2(world.dog.y - h.y, world.dog.x - h.x);
    else if (block) whipAt = tangent;
    const hx = h.x + Math.cos(whipAt) * 0.45, hy = h.y + Math.sin(whipAt) * 0.45 - 1.05 * LIFT;
    const ex = hx + Math.cos(whipAt) * 1.5 * whip, ey = hy + Math.sin(whipAt) * 1.5 * whip - 1.1 * (1 - whip) * LIFT;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = 0.06;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(ex + Math.cos(whipAt) * 0.7 * whip, ey + 0.1, ex + Math.cos(whipAt) * 0.5 * whip + 0.08, ey + 0.75); ctx.stroke();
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
      ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.lineTo(0.42, 0.42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -0.3); ctx.lineTo(0.16, -0.4); ctx.stroke();
      blob(ctx, 0.46, 0.43, 0.08, 0.08, 0, SKIN);
      blob(ctx, 0.2, -0.42, 0.08, 0.08, 0, SKIN);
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
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = dash ? 'butt' : 'round';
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

  function drawGuides(dt) {
    const z = world.zone, m = world.mind, d = world.dog, h = world.handler;
    const k = Math.min(1, 5 * dt);
    if (!eye) eye = { ...z.c };
    eye.x += (z.c.x - eye.x) * k; eye.y += (z.c.y - eye.y) * k;
    if (!guides) return;

    // The two zones. The inner one warms up when the dog is in it.
    const inside = z.dogOut < T.PRESSURE;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, PEN, 0, TAU); ctx.clip();
    ctx.globalAlpha = inside ? 0.16 : 0.07;
    blob(ctx, eye.x, eye.y, T.PRESSURE, T.PRESSURE, 0, inside ? '#ff9a3d' : '#2b3a1c');
    ctx.globalAlpha = 1;
    arc(T.PRESSURE, 0, TAU, inside ? '#ffb766' : '#ffffff', 0.05, inside ? 0.8 : 0.4, [0.18, 0.24]);
    ctx.restore();
    const away = z.dogAt + Math.PI, top = Math.sin(away) < 0 ? -1 : 1;
    const ty = eye.y + top * (T.PRESSURE - 0.55), cy = eye.y + top * (T.PRESSURE + 0.65);
    label('pressure zone', eye.x, ty, '#ffffff', 0.6, 13);
    if (Math.abs(cy) < PEN - 1) label('comfort zone', eye.x, cy, '#ffffff', 0.6, 13);

    if (T.LESSONS[world.lesson.step].title === 'Figure of eight') {
      T.GATES.forEach((g, i) => {
        const next = i === world.lesson.gate, past = i < world.lesson.gate;
        ctx.globalAlpha = past ? 0.25 : next ? 0.95 : 0.55;
        blob(ctx, g.x, g.y, next ? 0.22 : 0.12, next ? 0.22 : 0.12, 0, '#fff6cf');
        if (next) {
          ctx.strokeStyle = '#fff6cf'; ctx.lineWidth = 0.06;
          ctx.beginPath(); ctx.arc(g.x, g.y, 0.5 + 0.08 * Math.sin(world.time * 4), 0, TAU); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });
    }

    const color = TINT[z.part], ring = clamp(z.out, 2, 4.2);
    if (m.mode === 'flank') {
      // Where to stand, as an arc round the sheep: shoulder, with head before and back behind.
      const at = (a) => z.dogAt + a * m.dir, on = (p) => (z.part === p ? 0.95 : 0.4);
      const rear = T.SHOULDER[0] - (world.whip.out ? T.WHIP_REACH : 0);     // the whip lengthens your arm
      arc(ring, at(rear), at(T.SHOULDER[1]), TINT.shoulder, 0.16, on('shoulder'));
      arc(ring, at(T.SHOULDER[1] + 0.09), at(T.SHOULDER[1] + 0.75), TINT.head, 0.09, on('head'));
      arc(ring, at(rear - 0.09), at(rear - 0.75), TINT.back, 0.09, on('back'));
      arrow(z.dogOut, z.dogAt + m.dir * 0.12, m.dir, 0.6, '#ffffff', 0.5);
    } else if (m.mode === 'down' && z.part !== 'behind') {
      // Stand on one side and he leaves by the other.
      const side = T.word(world) ? Math.sign(z.offset) : 0;
      for (const q of [-1, 1]) {
        arc(ring, z.dogAt + q * 9 * T.DEG, z.dogAt + q * 55 * T.DEG, TINT.shoulder, 0.12, side === q ? 0.95 : 0.4);
        if (side === q) arrow(z.dogOut, z.dogAt - q * 0.12, -q, 0.6, '#ffffff', 0.8);
      }
    }

    if (z.part === 'behind') {
      // The balance line: handler at six o'clock, sheep in the middle, dog at twelve.
      const a = z.handlerAt + Math.PI, r = Math.min(z.dogOut, PEN);
      ctx.save();
      ctx.globalAlpha = 0.6; ctx.strokeStyle = '#fff6cf'; ctx.lineWidth = 0.06; ctx.setLineDash([0.3, 0.22]);
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(eye.x, eye.y);
      ctx.lineTo(eye.x + Math.cos(a) * r, eye.y + Math.sin(a) * r); ctx.stroke();
      ctx.restore();
    } else if (z.part !== 'none') {
      // Your pressure, and the part of the dog it lands on.
      const along = m.mode === 'down' ? 0.5 : { head: 0.6, shoulder: 0.2, back: -0.45 }[z.part];
      const px = d.x + Math.cos(d.heading) * along, py = d.y + Math.sin(d.heading) * along;
      const tint = m.mode === 'down' ? '#ffffff' : color;
      ctx.save();
      ctx.strokeStyle = tint; ctx.lineWidth = 0.07; ctx.globalAlpha = 0.65; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(px, py); ctx.stroke();
      ctx.restore();
    }
  }

  // Over the animals: the pressure point on the dog, and what was said.
  function drawWords() {
    const z = world.zone, m = world.mind, d = world.dog, h = world.handler, said = world.said;
    if (guides && m.mode === 'flank' && z.part !== 'none' && z.part !== 'behind') {
      const along = { head: 0.6, shoulder: 0.2, back: -0.45 }[z.part];
      const px = d.x + Math.cos(d.heading) * along, py = d.y + Math.sin(d.heading) * along - 0.2;
      blob(ctx, px, py, 0.17, 0.17, 0, '#26301c'); blob(ctx, px, py, 0.12, 0.12, 0, TINT[z.part]);
      const u = Math.hypot(d.x, d.y) || 1;            // name it on the inner side of the dog
      label(z.part === 'back' ? 'back end' : z.part, d.x - (d.x / u) * 2.1, d.y - (d.y / u) * 1.3, TINT[z.part], 1, 15);
    }
    const age = said ? world.time - said.at : 9;
    if (age < 1.6) {
      label(said.word === 'Which way?' ? '…' : said.word.replace(/!?$/, '!'), h.x, h.y - 1.75, '#ffffff', clamp((1.6 - age) * 2.5), 19, 700);
      if (!said.ok) label('?', d.x, d.y - 1.1, '#ffffff', clamp((1.6 - age) * 2.5), 22, 700);
    }
  }

  // ---------- lesson panel ----------
  const shown = {};
  const put = (id, text) => { if (shown[id] !== text) { shown[id] = text; el(id).textContent = text; } };
  let hintAt = 0, shownStep = -1;
  function drawPanel(now) {
    const l = world.lesson, L = T.LESSONS[l.step], fresh = shownStep !== l.step;
    shownStep = l.step;
    put('title', l.step < T.LESSONS.length - 1 ? `${l.step + 1}. ${L.title}` : L.title);
    put('say', T.word(world) ? `“${T.word(world)}”` : '(block a side first)');
    const text = L.hint(world);
    if (text && (fresh || (text !== shown.hint && now - hintAt > 450))) { put('hint', text); hintAt = now; }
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
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(innerHeight * dpr));
    // The lesson panel goes beside the pen or under it, whichever leaves the pen bigger.
    const W = innerWidth, H = innerHeight, beside = Math.min(H, W - 390), under = Math.min(W, H - 176);
    const below = under > beside, size = Math.max(260, beside, under);
    el('lesson').className = below ? 'below' : '';
    scale = (size * dpr) / (2 * (PEN + 1.2));
    ox = dpr * (below ? W / 2 : Math.min(W - size / 2, Math.max(W / 2, 390 + size / 2)));
    oy = dpr * (below ? Math.max(size / 2, (H - 176) / 2) : H / 2);
    drawGround();
  }
  addEventListener('resize', resize);
  resize();

  function draw(dt) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ground, 0, 0);
    useWorld(ctx);
    drawFence(false);
    drawGuides(dt);
    drawDust(dt);
    const cast = world.sheep.map((s, i) => ({ y: s.y, go: () => drawSheep(s, i) }));
    cast.push({ y: world.dog.y, go: () => drawDog(world.dog) });
    cast.push({ y: world.handler.y, go: () => drawHandler(world.handler) });
    cast.sort((a, b) => a.y - b.y).forEach((c) => c.go());
    drawFence(true);
    drawWords();
  }

  const DT = 1 / 60;
  let last = performance.now(), bank = 0;
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now; bank += dt;
    const input = readInput();
    while (bank >= DT) { T.step(world, input, saying, DT); saying = false; bank -= DT; }
    kickDust(world.dog, dt);
    world.sheep.forEach((s) => kickDust(s, dt));
    draw(dt);
    drawPanel(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  globalThis.game = { get world() { return world; } };   // handy in the console
})();
