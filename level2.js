// Level 2: the dog works on words alone, and learns to go where he does not like to: away from
// the handler, and all the way round in front of him. Each lesson is a run of steps. A step says
// what to do now (text), the word for it (say) and where to stand (go), so the hint, the ring on
// the ground and the rules can never tell the player different things.
(function () {
  'use strict';
  const { clamp, wrap, turnTo, fence } = Sim;
  const T = Training, { DEG, PRESSURE, LESSONS, headFor, inside, toDog } = T;
  const TAU = Math.PI * 2;
  const WORK = 9.2;                   // his circle, well out in the comfort zone
  const WIDE = { r: 22, long: 16 };   // the bigger pasture
  const HOME = { x: 0, y: 32 }, FAR = { x: 0, y: -18 };
  const TREES = [{ x: -13, y: 14 }, { x: 13, y: -2 }, { x: -11, y: -19 }];
  const WORDS = ['Come by', 'Away', 'Walk up', 'Lie down', 'Go back', 'Come here', 'Good boy'];

  const named = (dir) => (dir > 0 ? 'Come by' : 'Away');
  const lesson = (w) => LESSONS[w.lesson.step];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const around = (w, a, r) => {                              // a place round the sheep, inside the fence
    const x = w.zone.c.x + Math.cos(a) * r, y = w.zone.c.y + Math.sin(a) * r, f = fence(w, x, y), over = Math.max(0, 1.3 - f.gap);
    return { x: x - f.ux * over, y: y - f.uy * over };
  };
  // Bringing them to you, or driving? Once he can drive, he goes straight on from wherever he is.
  const bringing = (w) => behind(w) && (!lesson(w).steer || (!lesson(w).goals && Math.abs(opposite(w)) < 35 * DEG));
  const behind = (w) => Math.abs(w.zone.offset) > 100 * DEG;     // the sheep are between them
  const opposite = (w) => wrap(w.zone.handlerAt + Math.PI - w.zone.dogAt);     // how far he is from 12 o'clock

  // ---------- setting up ----------
  function setup(w) {
    const L = lesson(w), l = w.lesson, m = w.mind, place = (c) => w.sheep.forEach((s, i) => { s.x = c.x + [-1, 0.9, 0.1][i]; s.y = c.y + [-0.5, -0.8, 0.7][i]; });
    const sheep = L.sheep || { x: 0, y: 5 };
    if (L.wide) w.pen = { ...WIDE };
    place(sheep);
    w.parked = true; w.trust = 0; w.drift = 0;
    Object.assign(w.dog, { x: sheep.x, y: sheep.y + (L.gap || 10), heading: -Math.PI / 2, still: 9, crouch: 1 });
    Object.assign(w.handler, { x: sheep.x + 0.1, y: sheep.y + (L.stand || 3.4) });
    if (L.post) Object.assign(w.handler, L.post);
    if (L.runs) {
      const { stand } = L.runs[l.rep];
      Object.assign(w.dog, HOME);
      Object.assign(w.handler, { x: 0.1, y: l.rep || stand > 45 ? FAR.y + Math.min(stand, 47.5) : HOME.y - 3 });
    }
    Object.assign(m, {
      far: false, r0: 0, travel: 0, last: null, full: false, opened: true, want: WORK, cut: 0, cutting: 0,
      at12: 0, doubt: 0, deaf: 0, passed: false, side: Math.random() < 0.5 ? 1 : -1, bend: 0, keen: 0, line: 0,
      looked: 0, slow: 0, ease: 0, press: 0, praise: -9,
    });
    Object.assign(l, {
      part: L.first, fav: l.fav || (Math.random() < 0.5 ? 1 : -1), six: Math.PI / 2, dir: 0, warm: { 1: 0, [-1]: 0 },
      driven: 0, pushed: 0, round: 0, goal: 0, spot: null, looks: 0, since: w.time, moved: 0, away: 0, refused: -9, mixed: -9, blamed: -9, retry: false, aim: null, misses: 0, past: false,
    });
    l.dir = l.fav;
    w.zone = T.read(w);
    w.plan = { text: '' };
    w.plan = L.steps(w, 0);
  }

  // ---------- the dog ----------
  // The word the main button would say.
  // The main button. What the hint asks for comes first, so the word to say is always there to press.
  const word = (w) => (w.plan && ['Leash on', 'Walk up', 'Lie down'].includes(w.plan.say) ? w.plan.say : w.mind.mode === 'down' ? 'Walk up' : 'Lie down');

  function flank(w, dir) {
    const m = w.mind, z = w.zone, L = lesson(w), error = opposite(w), from = m.mode;
    const goesOn = m.full && from === 'here' && dir === m.dir;      // called in, then sent on round
    m.mode = 'flank'; m.dir = dir; m.at12 = 0; m.last = z.dogAt; m.press = 0; m.cutting = 0; m.cut = 0; m.grace = 0;
    m.sent = w.time; m.thanked = false; m.ease = 0;
    if (goesOn) { m.passed = true; m.doubt = 0; m.want = WORK; return; }
    m.far = z.dogOut > 16; m.r0 = z.dogOut; m.travel = 0;
    m.full = !!L.circles && (w.lesson.part === 'on' || Math.abs(error) < 40 * DEG); m.doubt = 0; m.passed = !m.full; m.deaf = m.full ? L.deaf?.[w.lesson.rep] || 0 : 0;
    m.opened = !L.tight || m.full || w.lesson.part === 'warm' || z.dogOut > 11 || !!(L.resets && w.lesson.rep === L.reps - 1);
    m.want = m.opened ? WORK : clamp(z.dogOut, 4.6, 7.4);
    m.slow = m.opened ? 0 : 3;
  }

  function speak(w, say) {
    const m = w.mind, z = w.zone, l = w.lesson, L = lesson(w);
    if (say === true) say = word(w);
    const said = (ok) => { w.said = { word: say, at: w.time, ok }; return ok; };
    if (m.mode === 'leash') return said(say === 'Good boy');
    if (say === 'Leash on') { if (m.mode !== 'down' || toDog(w) > 2.4) return said(false); m.mode = 'leash'; return said(true); }
    if (say === 'Lie down') { m.mode = 'down'; m.itch = 0; m.praise = w.time; return said(true); }
    if (say === 'Good boy') { m.thanked = true; m.happy = 5; m.keen = Math.max(0, m.keen - 0.5); return said(true); }
    if (say === 'Walk up') {
      if (m.mode === 'up') return said(true);
      m.mode = 'up'; m.bend = 0; m.keen = 0; m.line = 0; m.grace = 1; m.ease = 0;
      return said(true);
    }
    if (say === 'Come here') {
      if (m.mode === 'up' && !behind(w)) {
        // Called back while he is out in front, he starts looking over his shoulder.
        if (ahead(w).far > 1.6) { m.looked = 1.8; l.looks++; l.blamed = w.time; return said(false); }
        m.line = 3; m.bend = 0;
      } else m.mode = 'here';
      return said(true);
    }
    if (say === 'Go back') {
      if (m.mode === 'up') {
        if (!behind(w) && ahead(w).far > 2.5) { m.looked = 1.8; l.looks++; l.blamed = w.time; return said(false); }
        m.ease = 2.5; return said(true);
      }
      if (m.mode !== 'flank') return said(false);
      const pressed = z.part === 'shoulder' || m.press > 0.15;
      if (!pressed && (!m.opened || (m.cutting && L.runs[l.rep].help))) return said(false);
      if (!m.opened || m.cutting) m.praise = w.time;
      m.opened = true; m.want = WORK; m.cutting = 0; m.thanked = false; m.slow = 0;
      return said(true);
    }
    const dir = say === 'Come by' ? 1 : say === 'Away' ? -1 : 0;
    if (!dir) return said(false);
    if (m.mode === 'flank') {
      if (dir !== m.dir) { l.mixed = w.time; m.slow = 1.5; return said(false); }      // lie him down first, then turn him
      if (m.full && m.doubt && !m.passed) {
        if (m.deaf) { m.deaf = 0; m.doubt = Math.max(m.doubt, 0.1); m.stuck = true; return said(false); }
        if (m.stuck) return said(false);
        m.passed = true; m.doubt = 0;
      }
      return said(true);
    }
    // Standing on the side you send him to says the opposite of the word.
    if (!L.steer && m.mode === 'down' && !behind(w) && z.out < z.dogOut && z.offset * dir > 20 * DEG && z.out > 1) { l.refused = w.time; return said(false); }
    m.stuck = false;
    flank(w, dir);
    return said(true);
  }

  // How far he is in front of you on the way to the sheep, and how far to the side.
  function ahead(w) {
    const { c } = w.zone, d = w.dog, h = w.handler, far = Math.hypot(c.x - d.x, c.y - d.y) || 1, ux = (c.x - d.x) / far, uy = (c.y - d.y) / far;
    return { ux, uy, far: (d.x - h.x) * ux + (d.y - h.y) * uy, side: (d.x - h.x) * -uy + (d.y - h.y) * ux };
  }

  function think(w, dt) {
    const m = w.mind, d = w.dog, h = w.handler, z = w.zone, L = lesson(w), stay = { x: 0, y: 0 };
    for (const k of ['happy', 'line', 'looked', 'slow', 'ease', 'grace']) m[k] = Math.max(0, m[k] - dt);
    const q = toDog(w) || 1, towards = (h.vx * (d.x - h.x) + h.vy * (d.y - h.y)) / q;
    m.press = towards > 1 ? Math.min(0.6, m.press + dt) : Math.max(0, m.press - 0.4 * dt);
    const fetching = bringing(w) && m.mode !== 'flank';
    w.trust = fetching && m.mode === 'up' ? 1 : 0;
    w.parked = !(fetching && m.mode === 'up');
    // Out in the comfort zone he does not move them, and driving them is a walk, not a chase.
    w.calm = m.mode === 'flank' ? (m.opened && !m.cutting ? 0.6 : 1) : m.mode === 'up' && !fetching ? 0.72 : m.mode === 'down' ? 0.8 : 1;
    w.drift = m.mode === 'up' && !fetching ? (L.drift || 0) * (w.lesson.lean || 0) : 0;
    if (m.mode === 'down') return stay;
    if (m.mode === 'leash') return q < 1.3 ? stay : { x: h.x - d.x, y: h.y - d.y, speed: Math.min(4, 2.5 * q) };
    if (m.mode === 'here') return q < 2.2 ? stay : headFor(w, h.x, h.y, 4);
    if (m.mode === 'up') return fetching ? T.fetch(w, opposite(w)) : drive(w, dt);
    return circle(w, dt);
  }

  // Straight at the sheep. Left to himself he bends off to one side, to get round them.
  function drive(w, dt) {
    const m = w.mind, d = w.dog, h = w.handler, z = w.zone, L = lesson(w);
    if (m.looked) { d.heading = turnTo(d.heading, Math.atan2(h.y - d.y, h.x - d.x), 6 * dt); return { x: 0, y: 0 }; }
    const { ux, uy, side } = ahead(w);
    m.keen = Math.min(L.keen ?? 0.4, m.keen + (L.keen ?? 0.4) * 0.2 * dt);
    if (L.bends && !m.line && !m.grace) m.bend = Math.min(0.6, m.bend + 0.16 * dt);
    const lean = m.line ? -Math.sign(side) * clamp((Math.abs(side) - 1.1) / 1.5) * 0.9 : m.side * m.bend;
    const speed = (1.9 + m.keen) * clamp((z.dogOut - (m.ease ? 6 : 3.4)) / 2.2) * (m.happy ? 0.9 : 1);
    if (speed < 0.05) return { x: 0, y: 0 };
    let x = ux * Math.cos(lean) - uy * Math.sin(lean), y = uy * Math.cos(lean) + ux * Math.sin(lean);
    const hx = d.x - h.x, hy = d.y - h.y, q = Math.hypot(hx, hy) || 1, shy = 1.3 * clamp((1.9 - q) / 1);     // past you, not through you
    x += (hx / q) * shy; y += (hy / q) * shy;
    const f = fence(w, d.x, d.y);
    return f.gap < 1 && x * f.ux + y * f.uy > 0 ? { x: 0, y: 0 } : { x, y, speed };
  }

  // Round the sheep, out in the comfort zone, until he is told or reaches twelve o'clock.
  function circle(w, dt) {
    const m = w.mind, d = w.dog, z = w.zone, l = w.lesson, L = lesson(w), stay = { x: 0, y: 0 };
    m.travel += clamp(wrap(z.dogAt - m.last) * m.dir, -0.2, 0.2); m.last = z.dogAt;
    const left = (((opposite(w) * m.dir) % TAU) + TAU) % TAU, warm = l.part === 'warm';
    // Twelve o'clock: he waits for a word, and if none comes he starts to bring them.
    if (!L.steer && !warm && z.out > 0.9 && m.travel > (m.full ? 4.4 : 1) && (left < 0.14 || left > TAU - 0.5 || (m.at12 && (left < 0.5 || left > TAU - 0.8)))) {
      m.at12 += dt;
      if (m.at12 > 5) { m.mode = 'up'; m.bend = 0; }
      return stay;
    }
    m.at12 = 0;
    // Past nine or three o'clock he comes round to your side, which he has never done: he is unsure.
    if (m.full && !m.passed && m.travel > 75 * DEG) {
      m.doubt += dt;
      if (m.doubt > 6) { m.dir = -m.dir; m.full = false; m.passed = true; m.turned = w.time; m.travel = 0; m.doubt = 0; l.gaveUp = true; }
      if (m.doubt > 1.2) return stay;
    }
    if (!m.opened) {                                        // tight: he cuts in, and that moves the sheep
      m.want = Math.max(3.4, m.want - 0.5 * dt);
      if (z.part === 'shoulder' && z.dogOut < 6) m.want = Math.max(m.want, z.dogOut);
    }
    let r = m.want, speed = 5.2;
    if (m.far) {
      // An outrun: wide all the way. Part way round a young dog feels like cutting the corner.
      const run = L.runs?.[l.rep], tempted = run && run.tempt && !m.tried && m.travel > run.tempt * DEG;
      if (tempted) { m.tried = true; m.cutting = 0.01; }
      if (m.cutting) { m.cutting += dt; m.cut = Math.min(1, m.cut + 0.13 * dt); }
      else m.cut = Math.max(0, m.cut - 0.5 * dt);
      const k = clamp(m.travel / (160 * DEG));
      r = m.r0 + (WORK + 2 - m.r0) * k * k * (3 - 2 * k);
      r += (3.5 - r) * m.cut;
      speed = 8.6;
      if (left < 0.9 && m.travel > 1) speed = Math.min(speed, 2 + 7 * left);
    } else {
      if (left < 0.7 && !L.steer && !warm && m.travel > 1) speed = Math.min(speed, 2 + 5 * left);
      if (L.steer) {
        speed = 4.2;
        // Missed it before? Then he takes the last bit slowly, so you have time to say it.
        const rest = l.aim == null ? 9 : Math.abs(wrap(l.aim - z.dogAt));
        if (l.misses) speed = Math.min(speed, Math.max(2.4 / (1 + l.misses), 0.7) + 4 * Math.max(0, rest - 0.3));
      }
      if (warm) speed = 5.4;
      speed = Math.min(speed, 1.6 * Math.max(z.dogOut, 2.6));
      if (m.doubt) speed = 1;
      // You are standing on his circle: behind your back if you are near the sheep, else in front.
      const you = wrap(z.handlerAt - z.dogAt) * m.dir;
      if (you > -0.3 && you < 1.1 && Math.abs(z.out - r) < 2.2) r = z.out < r + 0.2 ? z.out + 2.2 : Math.max(5, z.out - 2.2);
    }
    if (m.slow) speed = Math.min(speed, 2.9);
    // Out of the pressure zone first, then round: a square flank.
    const square = m.opened && z.dogOut < PRESSURE + 0.8 ? clamp((z.dogOut - 4) / 4, 0.12) : 1;
    let p;
    for (let turn = clamp(3 / Math.max(z.dogOut, 1), 0.12, 0.6) * square, i = 0; i < 14; turn += 0.12, i++) {
      const a = z.dogAt + m.dir * turn, x = z.c.x + Math.cos(a) * r, y = z.c.y + Math.sin(a) * r;
      p = inside(w, x, y);
      const on = wrap(Math.atan2(p.y - z.c.y, p.x - z.c.x) - z.dogAt) * m.dir;      // along the fence, still onwards
      if ((p.x === x && p.y === y) || (on > 0.06 && dist(p, d) > 1.8)) break;
    }
    return headFor(w, p.x, p.y, speed);
  }

  // ---------- steps the lessons share ----------
  const to = (w, part) => { w.lesson.part = part; w.lesson.since = w.time; w.lesson.moved = 0; };
  const near = (w, p, r = 1.1) => dist(w.handler, p) < r;
  const said = (w, say, secs) => w.said && w.said.word === say && w.time - w.said.at < secs;
  const stopFirst = (w) => (w.mind.mode === 'down' ? null : { text: 'Lie him down first. Then take your place.', say: 'Lie down' });
  const between = (w, r = 3.2) => around(w, w.zone.dogAt, Math.min(r, Math.max(2, w.zone.dogOut - 2)));
  // To the other side of the sheep from him. Against the fence there may be no room for that.
  const across = (w, r) => {
    const a = w.zone.dogAt + Math.PI, { c } = w.zone;
    return fence(w, c.x + Math.cos(a) * 3, c.y + Math.sin(a) * 3).gap < 1 ? null : { text: 'Walk round, so the sheep are between you.', go: around(w, a, r) };
  };
  // Warnings that hold in any lesson, for a few seconds after the mistake.
  function slip(w) {
    const l = w.lesson, m = w.mind;
    if (w.time - l.blamed < 3) return { text: 'Not from behind: he will keep looking back at you. In front of you, just lie him down.', say: m.mode === 'down' ? null : 'Lie down' };
    if (w.time - l.mixed < 3 && m.mode === 'flank') return { text: 'Lie him down before you change his direction.', say: 'Lie down' };
    return null;
  }

  // Before he learns anything new, he goes round a few times both ways to warm up.
  function warmUp(w, dt, next) {
    const l = w.lesson, m = w.mind, z = w.zone, dir = l.warm[l.fav] < 1 ? l.fav : -l.fav, turn = wrap(z.dogAt - (l.lastAt ?? z.dogAt)); l.lastAt = z.dogAt;
    if (l.warm[1] >= 1 && l.warm[-1] >= 1) {
      if (m.mode !== 'down') return { text: 'He is warm and sharp now. Lie him down.', say: 'Lie down' };
      to(w, next); return null;
    }
    if (m.mode === 'flank') {
      l.warm[m.dir] = Math.min(1, l.warm[m.dir] + Math.max(0, turn * m.dir) / TAU);
      if (m.dir !== dir) return { text: 'That way is done. Lie him down, then send him the other way.', say: 'Lie down' };
      return { text: 'Warm him up first. Keep walking round at his shoulder.', go: around(w, z.dogAt + dir * 0.08, 3.2), quiet: true, shoulder: true };
    }
    if (m.mode !== 'down') return stopFirst(w);
    if (behind(w)) return { text: 'Go round to his side of the sheep.', go: between(w) };
    const spot = around(w, z.dogAt - dir * 0.45, 3.2);
    return near(w, spot, 1.4) || z.offset * dir < -14 * DEG ? { text: `${l.warm[l.fav] < 1 ? 'Warm him up, once round each way' : 'Now the other way'}. Say “${named(dir)}”.`, say: named(dir), go: spot }
      : { text: `Warm him up. Step to one side, so he can go “${named(dir)}”.`, go: spot };
  }

  // The drive: he comes up beside you, and you walk on to the sheep together.
  function driving(w, dt, { need, lead, next }) {
    const l = w.lesson, m = w.mind, z = w.zone, a = ahead(w), c = z.c;
    const step = l.was ? (c.x - l.was.x) * a.ux + (c.y - l.was.y) * a.uy : 0; l.was = { ...c };
    if (l.part === 'call') {
      if (m.mode === 'down') {
        if (Math.abs(z.offset) > 30 * DEG || z.out > z.dogOut - 1.4 || z.out < 1) {
          if (!behind(w) && Math.abs(a.far) < 1.6 && Math.abs(a.side) < 2.6) to(w, 'walk');
          else return { text: 'Go to your place between him and the sheep. Whip still, along your body.', go: between(w, 4) };
        } else return { text: 'Say “Walk up”. He walks straight up to you.', say: 'Walk up', go: between(w, 4) };
      } else if (m.mode === 'up' && !behind(w)) {
        if (a.far > -1.4) to(w, 'walk');
        else return Math.abs(a.side) > 1.3 && !m.line ? { text: 'He is bending away. Say “Come here” to line him up.', say: 'Come here', line: true }
          : { text: 'Stand still and let him come up beside you.', line: true };
      } else return stopFirst(w);
    }
    // Walking on together, or later behind him.
    if (step > 0 && m.mode === 'up' && !behind(w) && Math.abs(a.side) < 4.5 && a.far > (lead ? lead[0] : -3) && a.far < (lead ? lead[1] + 1 : 3.2)) l.driven += step;
    const ahead8 = fence(w, c.x + a.ux * 4, c.y + a.uy * 4).gap;
    if (l.driven >= need || (ahead8 < 0.5 && l.driven > need * 0.3)) {
      if (m.mode !== 'down') return { text: 'That is far enough. Lie him down, and let him stay.', say: 'Lie down' };
      l.driven = 0; l.was = null; to(w, next); return null;
    }
    const left = a.side > 0 ? -1 : 1;                         // the side of him you are on
    const beside = { x: w.dog.x + a.ux * (lead ? -4.5 : 0.5) - a.uy * left * (lead ? 0.6 : 1.5), y: w.dog.y + a.uy * (lead ? -4.5 : 0.5) + a.ux * left * (lead ? 0.6 : 1.5) };
    if (m.mode === 'flank' || m.mode === 'here') return { text: 'He should walk straight. Lie him down.', say: 'Lie down' };
    if (behind(w)) { to(w, 'call'); return stopFirst(w) || { text: 'Go round to his side of the sheep.', go: between(w, 4) }; }
    if (m.mode === 'down') {
      const ready = lead ? a.far > -1 && a.far < lead[1] : a.far < 1.3 && Math.abs(a.side) < 3 && a.far > -2.5;
      return ready ? { text: lead ? 'Send him on again. Say “Walk up”.' : 'You are beside him again. Say “Walk up”.', say: 'Walk up', go: beside }
        : { text: lead ? 'He waits for you. Come up behind him.' : 'He waits. Walk up beside him.', go: beside };
    }
    if (a.far > (lead ? lead[1] : 2)) return { text: lead ? 'That is a little too far for now. Lie him down and close up.' : 'He is getting ahead of you. Lie him down until you have caught up.', say: 'Lie down', line: true };
    if (Math.abs(a.side) > (lead ? 3.6 : 2.7) && !m.line) return a.far > 1.5 ? { text: 'He is bending away in front of you. Lie him down, and close up.', say: 'Lie down', line: true }
      : { text: 'He is drifting off to the side. Say “Come here”.', say: 'Come here', line: true };
    if (lead) return a.far < lead[0] ? { text: 'Hold back a little, and let him go on in front.', go: beside, line: true, quiet: true }
      : { text: 'He is driving them himself. Follow, and keep quiet.', go: beside, line: true, quiet: true };
    return { text: 'Walk with him, side by side, straight at the sheep.', go: beside, line: true, quiet: true };
  }

  // Send him round to twelve o'clock and let him bring them a few steps: his reward.
  function sendRound(w, dt, { next, reward = true, dir }) {
    const l = w.lesson, m = w.mind, z = w.zone;
    if (l.part === 'block') {
      if (m.mode === 'flank') { l.dir = m.dir; l.moved = 0; to(w, 'open'); return null; }
      if (m.mode !== 'down') return stopFirst(w);
      if (behind(w)) { to(w, 'twelve'); return null; }
      l.dir = dir; l.six = z.dogAt;
      const spot = around(w, z.dogAt - dir * 0.5, Math.max(2.2, z.dogOut - 1.6)), ready = z.offset * dir < -9 * DEG && z.out < z.dogOut + 0.5 && dist(w.handler, spot) < 2;
      return { text: ready ? `${l.retry ? 'Try again. ' : ''}The other way is blocked. Say “${named(dir)}”.` : `Step just in front of him, to block the “${named(-dir)}” side.`, say: ready ? named(dir) : null, go: spot, path: dir, whip: dir };
    }
    if (l.part === 'open') {
      if (m.mode === 'down') { l.retry = true; to(w, behind(w) ? 'twelve' : 'block'); return null; }
      if (m.mode !== 'flank') return stopFirst(w);
      if (m.opened) { to(w, 'release'); return null; }
      if (m.travel > 80 * DEG) return { text: 'He went in tight, and that is no good. Lie him down and set him up again.', say: 'Lie down' };
      const press = z.part === 'shoulder' || m.press > 0.15;
      return { text: 'Quick steps towards his shoulder, and say “Go back”.', say: press ? 'Go back' : null, go: around(w, z.dogAt + m.dir * 0.12, Math.max(2, z.dogOut - 1.4)), path: m.dir, press: true };
    }
    if (l.part === 'release') {
      if (m.mode === 'up' && behind(w)) { to(w, 'twelve'); return null; }
      if (m.mode === 'down') { if (behind(w) || Math.abs(opposite(w)) < 50 * DEG) to(w, 'twelve'); else { l.retry = true; to(w, 'block'); } return null; }
      if (m.mode !== 'flank') return stopFirst(w);
      if (m.at12) { to(w, 'twelve'); return null; }
      const thank = !m.thanked && w.time - m.praise < 2.5;
      return { text: thank ? 'He opened out! Tell him “Good boy”, and let go.' : 'Walk backwards, away from the sheep. He goes on to 12 o’clock.', say: thank ? 'Good boy' : null, go: around(w, l.six, 6.5), path: m.dir, quiet: true };
    }
    if (l.part === 'twelve') {
      if (m.mode === 'down') {
        l.retry = false;
        if (!reward) { to(w, next); return null; }
        return { text: 'Now quickly “Walk up”. Bringing them is his reward.', say: 'Walk up', go: around(w, l.six, 6.5), clock: true };
      }
      if (m.mode === 'up' && behind(w) && reward) { to(w, 'reward'); return null; }
      return { text: 'He is at 12 o’clock. Tell him to lie down.', say: 'Lie down', clock: true };
    }
    if (l.part === 'reward') {
      if (m.mode === 'down') { if (l.moved > 2 || w.zone.out < 3) { to(w, next); return null; } if (!behind(w)) { const p = across(w, 4); if (!p) to(w, next); return p; } return { text: 'Let him bring them a few steps. Say “Walk up”.', say: 'Walk up' }; }
      if (m.mode !== 'up' || !behind(w)) return stopFirst(w);
      return l.moved > 3.5 || (z.out < 2.6 && l.moved > 1.5) ? { text: 'Good. That was his reward. Lie him down.', say: 'Lie down' }
        : { text: 'Walk backwards and let him bring them a few steps.', go: around(w, z.handlerAt, z.out + 3), quiet: true, balance: true };
    }
    return null;
  }

  // Which way to send him so that the sheep go towards the goal: he has to be straight behind them.
  function steer(w, goal, o = {}) {
    const l = w.lesson, m = w.mind, z = w.zone;
    const want = Math.atan2(z.c.y - goal.y, z.c.x - goal.x), off = wrap(want - z.dogAt), dir = off > 0 ? 1 : -1, wide = Math.abs(off);
    l.aim = want; if (m.mode !== 'flank') l.past = false;
    const mark = around(w, want, Math.min(WORK, Math.max(5.5, z.dogOut))), extra = { goal, mark, ...o.stay ? { go: o.stay } : {} };
    if (m.mode === 'here') return { text: 'Lie him down, and start again from there.', say: 'Lie down', ...extra };
    if (m.mode === 'flank') {
      const rest = (((off * m.dir) % TAU) + TAU) % TAU;
      if (rest > Math.PI * 1.25 && rest < TAU - 0.6) { if (!l.past) l.misses++; l.past = true; }
      if (rest > Math.PI * 1.25 && rest < TAU - 0.6) return { text: 'He is going the wrong way round. Lie him down.', say: 'Lie down', ...extra };
      if (rest < 0.3 || rest > TAU - 0.6) return { text: 'He is straight behind them. Say “Walk up”.', say: 'Walk up', ...extra };
      return { text: 'Let him go round, until the sheep are between him and the big ring.', ...extra };
    }
    if (wide > (m.mode === 'down' ? 0.35 : 0.5)) return { text: `The sheep will miss the big ring. Send him “${named(dir)}”, to get behind them.`, say: named(dir), ...extra };
    if (m.mode === 'down') return { text: 'He is in line. Say “Walk up”.', say: 'Walk up', ...extra };
    return { text: z.dogOut < 4.6 ? 'He is close. Say “Go back”, to keep his distance.' : 'Good line. Say nothing, and let him drive.', say: z.dogOut < 4.6 && !m.ease ? 'Go back' : null, quiet: true, ...extra };
  }

  // ---------- lessons ----------
  const lap = (w, reps) => { const l = w.lesson; l.rep++; l.dir = -l.dir; return l.rep >= reps; };

  // The long outrun, step by step as he does it himself.
  function outrun(w, dt) {
    const L = lesson(w), l = w.lesson, m = w.mind, z = w.zone, h = w.handler, plan = L.runs[l.rep], dir = plan.other ? -l.fav : l.fav;
    const feet = plan.stand > 45, six = { x: 0, y: HOME.y - 1.5 }, ten = dir > 0 ? '10' : '2';
    const start = feet ? { x: HOME.x - (dir > 0 ? -1.9 : 1.9), y: HOME.y - 0.6 } : { x: z.c.x + dir * (plan.stand > 20 ? 1.6 : 1.4) * (plan.stand / 15), y: z.c.y + plan.stand };
    const redo = () => { l.redo = true; };
    if (m.mode === 'leash') return { text: 'Good dog. Back to the start.' };
    if (l.part === 'set') {
      if (m.mode === 'flank') { to(w, 'run'); return null; }
      if (m.mode !== 'down') return stopFirst(w);
      if (z.dogOut < 30) { redo(); return { text: 'Calmly back to the start.' }; }
      const there = near(w, start, 1.1), clear = z.offset * dir < 0 || feet;
      if (!there) return { text: feet ? 'Send him from your feet. Stand beside him, on the side you want to block.' : `Walk backwards to the ring, with your eyes on him.${l.rep ? '' : ' He stays.'}`, go: start, path: dir };
      return { text: `${l.rep ? '' : 'Start with the side he likes best. '}Say “${named(dir)}”.`, say: clear ? named(dir) : null, go: start, path: dir };
    }
    if (l.part === 'run') {
      if (m.mode === 'down') {
        if (Math.abs(opposite(w)) < 50 * DEG && m.travel > 1.8) { to(w, 'twelve'); return null; }
        if (w.time - m.praise > 1.5) redo();
        return { text: m.cut > 0.2 ? 'Good: never let him finish it wrong. Start that one over.' : 'He stopped short. Start that one over.' };
      }
      if (m.mode !== 'flank') { if (behind(w) && m.travel > 1.8) { to(w, 'twelve'); return null; } return { text: 'That is not an outrun. Lie him down, and start over.', say: 'Lie down' }; }
      if (m.dir !== dir) return { text: `He was to go “${named(dir)}”. Lie him down, and start over.`, say: 'Lie down' };
      if (m.at12) { to(w, 'twelve'); return null; }
      const shoulder = around(w, z.dogAt - dir * 0.05, Math.min(z.out + 1, Math.max(4, z.dogOut - 4)));
      if (m.cut > 0.75 || (z.dogOut < 10 && m.travel < 100 * DEG)) return { text: 'He came in too tight. Lie him down, and set him up again.', say: 'Lie down' };
      if (m.cutting > 0.6) {
        const pressed = z.part === 'shoulder' || m.press > 0.15;
        return plan.help ? { text: 'He is coming in tight. Walk at his shoulder, and say “Go back”.', say: pressed ? 'Go back' : null, go: { x: w.dog.x, y: w.dog.y }, press: true, path: dir }
          : { text: 'He is coming in tight. Say “Go back”.', say: 'Go back', path: dir };
      }
      if (!m.thanked && m.tried && w.time - m.praise < 3) return { text: 'He opened out again. Tell him “Good boy”, and stop pressing.', say: 'Good boy', path: dir, quiet: true };
      if (m.travel > 112 * DEG) return { text: `He is past ${ten} o’clock, and still wide. Walk backwards to where he started.`, go: six, path: dir, quiet: true };
      return feet ? { text: 'Watch his line. He should stay wide all the way round.', path: dir, quiet: true }
        : { text: 'Follow his shoulder, and keep the same distance from him.', go: around(w, z.dogAt - dir * 0.05, Math.min(plan.stand, Math.max(4, z.dogOut - 6))), path: dir, quiet: true };
    }
    if (l.part === 'twelve') {
      if (m.mode === 'down') return behind(w) ? { text: 'Quickly release him: say “Walk up”. Keep walking backwards.', say: 'Walk up', go: six, clock: true } : across(w, 8) || (redo(), { text: 'No room there. Calmly back to the start.' });
      if (m.mode === 'up' && behind(w)) { to(w, 'bring'); return null; }
      return { text: 'He is at 12 o’clock. Tell him to lie down.', say: 'Lie down', go: six, clock: true };
    }
    if (l.part === 'bring') {
      const home = z.out < 5 && h.y > 14;
      if (m.mode === 'down') { if (home) { to(w, 'leash'); return null; } return behind(w) ? { text: 'Say “Walk up”, and let him bring them.', say: 'Walk up', go: six } : across(w, 4) || (redo(), { text: 'No room there. Calmly back to the start.' }); }
      if (m.mode !== 'up') return stopFirst(w);
      return home ? { text: 'He has brought them to you. Lie him down.', say: 'Lie down' } : { text: 'Walk backwards to where he started, and let him bring them calmly.', go: six, quiet: true, balance: true };
    }
    if (m.mode !== 'down') return { text: 'Lie him down again, and tell him to stay.', say: 'Lie down' };
    return toDog(w) < 2.2 ? { text: 'Put the leash on.', say: 'Leash on' } : { text: 'Do not call him. Go to him with the leash.', go: { x: w.dog.x, y: w.dog.y }, soft: true };
  }

  // Warm up, drive, lie down, send round, bring: again and again.
  const driveLesson = (o) => (w, dt) => {
    const l = w.lesson, m = w.mind;
    if (l.part === 'warm') return warmUp(w, dt, 'call');
    if (l.part === 'call' || l.part === 'walk') return driving(w, dt, { ...o, next: 'block' });
    if (l.part === 'next') {
      if (l.rep >= o.reps) return { text: 'Well done, both of you.' };
      if (m.mode !== 'down') return stopFirst(w);
      l.was = null; to(w, 'call'); return null;
    }
    const plan = sendRound(w, dt, { next: 'next', dir: l.dir });
    if (l.part === 'next') lap(w, o.reps);
    return plan;
  };

  // The inside flank: on from twelve o'clock, all the way round, in front of you in the end.
  function circles(w, dt) {
    const L = lesson(w), l = w.lesson, m = w.mind, z = w.zone, dir = l.fav * (L.turns?.[l.rep] || 1), from = L.from[l.rep] ?? 3.4;
    if (l.rep >= L.from.length) return { text: 'Well done, both of you.' };
    if (l.part === 'warm') return warmUp(w, dt, 'call');
    if (l.part === 'call' || l.part === 'walk') return driving(w, dt, { need: 3, next: 'block' });
    if (['block', 'open', 'release'].includes(l.part)) { const p = sendRound(w, dt, { next: 'on', reward: false, dir }); if (l.part !== 'twelve') return p; }
    if (l.part === 'twelve') {
      if (m.mode === 'down') { l.moved = 0; l.six = z.dogAt + Math.PI; to(w, 'on'); return null; }
      return { text: 'He is at 12 o’clock. Tell him to lie down.', say: 'Lie down', clock: true };
    }
    if (l.part === 'on' && m.mode === 'down' && Math.abs(wrap(z.dogAt + Math.PI - l.six)) > 25 * DEG) l.six = z.dogAt + Math.PI;
    if (l.part !== 'round' || !l.place || z.out < 1.9) l.place = around(w, l.six, from);         // it stays put while he goes round
    const spot = l.place, place = near(w, spot, 1.7), show = { go: spot, clock: true };
    if (l.part === 'on') {
      if (m.mode === 'flank' && m.dir === dir) { to(w, 'round'); return null; }
      if (m.mode !== 'down') return { text: m.mode === 'up' ? 'Only lie him down. He should not bring them now.' : 'Lie him down, and set him up again.', say: 'Lie down', ...show };
      if (!place) return { text: from < 5 ? 'Go to the ring, at 6 o’clock.' : from < 10 ? 'Step back to the ring, onto his circle.' : 'Now go right back, towards the fence.', ...show };
      return { text: L.first === 'warm' ? `Quickly now: “${named(dir)}” again, so he keeps going that way.` : `Say “${named(dir)}”. He goes all the way round.`, say: named(dir), circle: dir, ...show };
    }
    if (l.part === 'round') {
      if (m.mode === 'here') return toDog(w) < z.out + 7 || w.time - m.sent > 0.3 ? { text: `He is coming towards you. Say “${named(dir)}” at once!`, say: named(dir), circle: dir, ...show } : { text: 'He is coming.', ...show };
      if (m.mode === 'down') {
        if (l.gaveUp) return { text: `He turned back. Block that side, and say “${named(dir)}”.`, say: (l.gaveUp = false, null), ...show };
        if (m.travel > 280 * DEG && Math.abs(opposite(w)) < 60 * DEG) { l.rep++; l.six = z.handlerAt; to(w, L.first === 'warm' && l.rep < L.from.length ? 'goto' : 'on'); return null; }
        return { text: `He is not round yet. Say “${named(dir)}”.`, say: named(dir), circle: dir, ...show };
      }
      if (m.mode !== 'flank') return stopFirst(w);
      if (m.dir !== dir) return { text: 'He turned back. Lie him down, and send him again.', say: 'Lie down', ...show };
      if (m.at12) return { text: 'All the way round! Tell him to lie down.', say: 'Lie down', ...show };
      if (m.doubt && !m.passed) return m.stuck ? { text: 'He does not understand. Say “Come here”, to get him moving towards you.', say: 'Come here', whip: dir, ...show }
        : { text: `He is unsure and slows down. Say “${named(dir)}” again.`, say: named(dir), whip: dir, circle: dir, ...show };
      const past = m.travel > 100 * DEG && m.travel < 230 * DEG;
      return { text: past ? (z.out < WORK + 0.3 ? 'Good. He goes behind your back, and that is fine for now.' : 'Good! He goes round in front of you.') : 'Stay where you are, and let him go round.', circle: dir, quiet: true, ...show };
    }
    // Go to him, and take it from the start again.
    if (m.mode !== 'down') return stopFirst(w);
    if (toDog(w) > 5.5) return { text: 'Leave him lying there. Walk round to him, and we do it again.', go: between(w, z.dogOut - 3.5) };
    l.was = null; l.driven = 0; to(w, 'call'); return null;
  }

  // The joystick: stand still, stop him anywhere, and send him either way.
  function changes(w) {
    const L = lesson(w), l = w.lesson, m = w.mind, z = w.zone, stand = around(w, Math.PI / 2, 13.5);
    if (l.goal >= L.stops.length) return { text: 'Well done, both of you.' };
    if (l.fixed == null) { l.fixed = Math.PI / 2; l.sent = false; }
    const want = l.fixed + L.stops[l.goal] * 30 * DEG * l.fav, off = wrap(want - z.dogAt), show = { spot: want, go: stand, clock: true };
    const back = L.ways[l.goal] * l.fav;
    l.aim = want;
    if (m.mode === 'up' || m.mode === 'here') return { text: 'Not towards the sheep yet. Lie him down.', say: 'Lie down', ...show };
    if (m.mode === 'down') {
      if (l.sent && Math.abs(off) < 24 * DEG) { l.goal++; l.sent = l.missed = false; l.misses = Math.max(0, l.misses - 1); m.praise = w.time; return null; }
      l.sent = false;
      const dir = l.missed ? (off > 0 ? 1 : -1) : back;
      if (!near(w, stand, 2)) return { text: 'Go back to the ring by the fence. From there you only use your voice.', ...show };
      return { text: `${l.missed ? 'Not quite there. ' : ''}Send him to the bright mark: “${named(dir)}”.`, say: named(dir), circle: 0, ...show };
    }
    l.sent = true;
    const rest = (((off * m.dir) % TAU) + TAU) % TAU;
    if (Math.abs(off) < 17 * DEG) { l.missed = false; return { text: 'There. Tell him to lie down.', say: 'Lie down', ...show }; }
    if (rest > 300 * DEG) { if (!l.missed) l.misses++; l.missed = true; return { text: 'He is past it. Lie him down, then send him back.', say: 'Lie down', ...show }; }
    return { text: 'Stand still. Lie him down when he reaches the mark.', quiet: true, ...show };
  }

  // Driving to a ring, or from one to the next.
  function targets(w) {
    const L = lesson(w), l = w.lesson, m = w.mind, z = w.zone, goal = L.goals[l.goal];
    if (!goal) return { text: 'Well done, both of you.' };
    if (!l.lean) l.lean = l.fav;
    const stay = L.post, there = dist(z.c, goal) < (L.size || 3.2);
    if (there) {
      if (m.mode !== 'down') return { text: 'They are there! Lie him down.', say: 'Lie down', goal };
      l.goal++; l.lean = -l.lean; return null;
    }
    const plan = steer(w, goal, stay ? { stay } : {});
    if (stay && dist(w.handler, stay) > 4) return { ...plan, text: 'Stay at 6 o’clock, in the small ring. They should cross in front of you.', say: m.mode === 'down' ? null : 'Lie down', go: stay };
    return plan;
  }

  // Out of the pressure zone first, round it, and only then straight in.
  function squares(w, dt) {
    const L = lesson(w), l = w.lesson, m = w.mind, z = w.zone, dir = l.rep % 2 ? -l.fav : l.fav;
    if (l.rep >= L.reps) return { text: 'Well done, both of you.' };
    if (l.part === 'block' || l.part === 'open') {
      if (l.part === 'block' && m.mode === 'down') l.start = { ...z.c };
      const p = sendRound(w, dt, { next: 'side', dir });
      if (['block', 'open'].includes(l.part)) return p;
      if (l.part === 'twelve') to(w, 'side');
    }
    const out = { path: m.dir, quiet: true };
    if (l.part === 'release') {
      if (m.mode === 'down') { to(w, m.travel > 60 * DEG ? 'side' : 'block'); return null; }
      if (m.mode !== 'flank') return stopFirst(w);
      if (!m.thanked && w.time - m.praise < 2.5) return { text: 'That is square: straight out, and the sheep stay calm. Tell him “Good boy”.', say: 'Good boy', ...out };
      return m.travel > 80 * DEG ? { text: 'Far enough. Lie him down, out in the comfort zone.', say: 'Lie down', path: m.dir } : { text: 'Let him go round, out in the comfort zone.', ...out };
    }
    if (l.part === 'side') {
      if (m.mode === 'up') { l.moved = 0; to(w, 'in'); return null; }
      if (m.mode !== 'down') return stopFirst(w);
      return { text: 'Now “Walk up”: straight in, and the sheep go straight away from him.', say: 'Walk up', line: true };
    }
    if (l.part === 'in') {
      if (m.mode === 'down') { if (l.moved < 1.5) return { text: 'Say “Walk up”, and let him move them a little.', say: 'Walk up' }; l.finished = true; return { text: l.rep < L.reps - 1 ? 'Good. Set him up again, for the other side.' : 'Well done, both of you.' }; }
      if (m.mode !== 'up') return stopFirst(w);
      return l.moved > 2.5 ? { text: 'They moved because you asked for it. Lie him down.', say: 'Lie down' } : { text: 'See how they move straight away from him.', line: true, quiet: true };
    }
    to(w, 'block'); return null;
  }

  const LEVEL = [
    {
      title: 'A longer outrun', wide: true, pace: 1.7, first: 'set', sheep: FAR,
      why: 'The same outrun, twice as long, in a bigger pasture.',
      points: [
        '**Start close to the sheep**, with his better side.',
        '**If he comes in tight**, press on his shoulder and say “Go back”.',
        '**When he opens out**, praise him and let go.',
      ],
      avoid: '**Do not call him** at the end. Go to him with the leash.',
      runs: [{ stand: 15, tempt: 50, help: true }, { stand: 15, tempt: 62, help: true, other: true }],
      steps: outrun, parts: ['set', 'run', 'twelve', 'bring', 'leash'], reps: 2,
    },
    {
      title: 'Step by step to your feet', wide: true, pace: 1.7, first: 'set', sheep: FAR,
      why: 'In the end he leaves from right beside you.',
      points: [
        '**Each time**, stand a little closer to him.',
        '**If he keeps coming in tight**, you went too fast: go back a step.',
        '**Take your time.** Only how well he does it matters.',
      ],
      runs: [{ stand: 28, tempt: 60 }, { stand: 28, other: true }, { stand: 48 }, { stand: 48, tempt: 70, other: true }],
      steps: outrun, parts: ['set', 'run', 'twelve', 'bring', 'leash'], reps: 4,
    },
    {
      title: 'The first drive', first: 'warm', tight: true, bends: true, keen: 2.2, reps: 2,
      why: 'Now he takes the sheep away from you. That does not come naturally.',
      points: [
        '**Walk beside him**, straight at the sheep.',
        '**If he gets ahead**, lie him down and catch up.',
        '**If he drifts off** beside you, say “Come here”.',
      ],
      avoid: '**Never say “Come here”** when he is in front of you.',
      steps: driveLesson({ need: 7, reps: 2 }), parts: ['call', 'walk', 'block', 'open', 'release', 'twelve', 'reward'],
    },
    {
      title: 'Let him go ahead', first: 'call', tight: true, keen: 0.9, reps: 2,
      why: 'He walks further in front, and drives them himself.',
      points: [
        '**Hold back** a little, and follow.',
        '**Keep quiet**, so he looks only at the sheep.',
      ],
      avoid: '**Never correct him from behind**, or he keeps turning round to look at you.',
      steps: driveLesson({ need: 12, reps: 2, lead: [2.5, 8] }), parts: ['call', 'walk', 'block', 'open', 'release', 'twelve', 'reward'],
    },
    {
      title: 'All the way round', first: 'warm', circles: true, deaf: [0, 1], from: [3.6, 3.6],
      why: 'So far he stops at 12 o’clock. Now he learns the whole circle.',
      points: [
        '**Lie him down at 12**, and quickly say the same word again.',
        '**On your side he gets confused.** Say it once more.',
        '**Still stuck?** Say “Come here”, then the word again.',
        '**Behind your back** is fine for now.',
      ],
      steps: circles, parts: ['call', 'walk', 'block', 'open', 'release', 'twelve', 'on', 'round'], reps: 2, bends: false, keen: 0.5,
    },
    {
      title: 'Back to the fence', first: 'on', circles: true, from: [3.6, 8.8, 14], sheep: { x: 0, y: 8 }, gap: -9.4, turns: [1, 1, 1],
      why: 'He should go round in front of you, not behind your back.',
      points: [
        '**Step back a little** each time.',
        '**First onto his circle**, then to the fence, where there is no room behind you.',
      ],
      avoid: '**Do not go all the way back** at once.',
      steps: circles, parts: ['call', 'walk', 'block', 'open', 'release', 'twelve', 'on', 'round'], reps: 3,
    },
    {
      title: 'Change of direction', first: 'on', steer: true, sheep: { x: 0, y: 7 }, gap: -9.4, stand: 13.5,
      why: 'In the end you can put him anywhere, like with a joystick.',
      points: [
        '**Stand still**, and use only your voice.',
        '**Lie him down first**, then give the new word.',
        '**Both ways**, from any place on the circle.',
      ],
      stops: [3, 7, 3, 9, 5], ways: [-1, 1, -1, 1, -1],
      steps: changes, parts: [],
    },
    {
      title: 'A longer drive', wide: true, pace: 1.4, first: 'go', steer: true, drift: 0.55, keen: 0.5, sheep: { x: 0, y: 15 }, gap: 8, stand: 11,
      why: 'The further he drives them, the more they drift to one side.',
      points: [
        '**Watch the line** from him through the sheep to the big ring.',
        '**If they drift**, a short “Come by” or “Away” puts him behind them.',
        '**Then “Walk up”** takes them on.',
      ],
      goals: [{ x: 4, y: 2 }, { x: -5, y: -19 }], size: 4,
      steps: targets, parts: [],
    },
    {
      title: 'Cross drive', wide: true, pace: 1.4, first: 'go', steer: true, drift: 0.35, keen: 0.5, sheep: { x: 11, y: 0 }, gap: 9, stand: 15, post: { x: 0, y: 17 },
      why: 'He takes the sheep across in front of you, from 3 o’clock to 9 and back.',
      points: [
        '**Stay at 6 o’clock.**',
        '**Use only your voice.**',
        '**If he gets too close**, say “Go back”.',
      ],
      goals: [{ x: -12, y: 0 }, { x: 12, y: 0 }], size: 4,
      steps: targets, parts: [],
    },
    {
      title: 'From tree to tree', wide: true, pace: 1.4, first: 'go', steer: true, drift: 0.35, keen: 0.6, trees: true, sheep: { x: 8, y: 20 }, gap: 8, stand: 10,
      why: 'Give the work a purpose. Even a finished dog needs this to stay sharp.',
      points: [
        '**Take the sheep** from one tree to the next.',
        '**Keep his flanks wide**, and his distance good.',
      ],
      goals: TREES, size: 4.4,
      steps: targets, parts: [],
    },
    {
      title: 'Square flanks', first: 'block', tight: true, keen: 0.3, sheep: { x: 0, y: 3 }, gap: 5.6, stand: 2.6, reps: 3, resets: true,
      why: 'If he slices past them, the sheep move before you asked for it.',
      points: [
        '**On a side word** he goes straight out first, and only then round.',
        '**Stand between** him and the sheep.',
        '**Press on his shoulder** until he always does it right.',
      ],
      steps: squares, parts: ['block', 'open', 'release', 'side', 'in'],
    },
  ];
  const doneBy = {
    outrun: (w) => w.lesson.rep >= lesson(w).reps, goals: (w) => w.lesson.goal >= (lesson(w).goals || lesson(w).stops).length,
    reps: (w) => w.lesson.rep >= (lesson(w).from ? lesson(w).from.length : lesson(w).reps),
  };
  for (const L of LEVEL) {
    Object.assign(L, { two: true, field: true, hint: (w) => w.plan.text });
    L.done = L.goals || L.stops ? doneBy.goals : doneBy.reps;
    L.progress = (w) => {
      const l = w.lesson, all = (L.goals || L.stops || L.from || { length: L.reps }).length, n = L.goals || L.stops ? l.goal : l.rep;
      const order = ['next', 'goto', 'set', 'warm', 'run', 'call', 'walk', 'block', 'open', 'release', 'twelve', 'on', 'side', 'reward', 'bring', 'round', 'in', 'leash'];
      return (n + (L.goals || L.stops || n >= all ? 0 : 0.05 * order.indexOf(l.part))) / all;
    };
  }
  const FREE = {
    title: 'Free practice: big pasture', two: true, field: true, wide: true, free: true, pace: 1.5, first: 'free', drift: 0.3, keen: 0.6, trees: true, circles: false, steer: true, sheep: { x: 0, y: 0 }, gap: 22, stand: 19.5,
    why: 'Everything he knows, with nothing to finish.',
    points: [
      '**Try it all**: outruns, drives and cross drives, from tree to tree.',
      '**Keep him wide**, and praise him often.',
      '**Stop** while he is still happy to work.',
    ],
    hint: (w) => w.plan.text, done: () => false,
    steps: () => ({ text: 'Work him as you like. Lie him down before you change his direction.' }),
  };
  LESSONS.splice(16, 0, ...LEVEL);
  LESSONS.push(FREE);

  // ---------- each moment ----------
  function teach(w, before, dt) {
    const l = w.lesson, L = lesson(w), z = w.zone;
    if (L.trees) for (const b of [...w.sheep, w.dog, w.handler]) for (const t of TREES) {      // round the trunk, not through it
      const q = dist(b, t) || 0.01;
      if (q < 1) { b.x = t.x + (b.x - t.x) / q; b.y = t.y + (b.y - t.y) / q; }
    }
    l.moved += Math.hypot(z.c.x - before.c.x, z.c.y - before.c.y);
    let plan = null;
    for (let i = 0; i < 6 && !plan; i++) plan = L.steps(w, i ? 0 : dt);          // a finished step hands over to the next
    w.plan = slip(w) || plan || { text: 'Lie him down.', say: 'Lie down' };
    if (w.time - l.refused < 3 && w.mind.mode === 'down') w.plan = { ...w.plan, text: 'You are standing in his way. Step over to the other side of him.' };
    if (L.progress) l.progress = clamp(L.progress(w));
    if ((L.runs && (l.redo || w.mind.mode === 'leash')) || l.finished) {
      l.done = (l.done || 0) + dt;
      if (l.done < 1) return;
      const rep = l.redo ? l.rep : l.rep + 1;
      if (rep >= (L.runs ? L.runs.length : L.reps)) return T.goTo(w, l.step + 1);
      const { step, fav } = l, time = w.time, fresh = T.create(step, rep);
      Object.assign(w, fresh); w.lesson.fav = fav; w.time = time; w.reset = time; setup(w); w.advice.at = time - 9; w.lesson.progress = clamp(L.progress(w));
      return;
    }
    if (!L.free && L.done(w)) T.goTo(w, l.step + 1);
  }

  Object.assign(T.MARKS, {
    press: 'Body pressure: walk this way, at his shoulder, and say “Go back”. When he opens out, let go.',
    beside: 'Your place beside him. The dashed line runs straight from him to the sheep.',
    ahead: 'Your place, a little way behind him. He walks the dashed line on his own.',
    whole: 'The whole circle, past 12 o’clock and round to where he started.',
    blocking: 'The whip, held out on the side he should not take.',
    mark: 'The bright mark: this is where you want him.',
    line2: 'The way the sheep will go if he walks up now. It should point at the big ring.',
    goal: 'The big ring: take the sheep into it.',
    tree: 'The tree with the big ring is the next one. Take the sheep to it.',
    home2: 'Your place, at 6 o’clock. Stay there and use your voice.',
    square: 'His way on a square flank: straight out, round, then straight in.',
  });

  globalThis.LevelTwo = { setup, think, speak, word, teach, ahead, opposite, behind, around, WORDS, WORK, WIDE, TREES, LEVEL };
})();
