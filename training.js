// The round-pen lesson: the player is the handler, the dog thinks for itself and answers
// to where the handler stands. No drawing in here. Angles run clockwise on screen, so
// direction +1 is "come by" (clockwise round the sheep) and -1 is "away".
(function () {
  'use strict';
  const { PEN, createWorld, clamp, wrap, turnTo } = Sim;
  const DEG = Math.PI / 180;

  const PRESSURE = 6.5;               // inside this the sheep feel the dog
  const WORK = 9.6;                   // where a dog held off by the shoulder settles
  const SHOULDER = [-24 * DEG, 28 * DEG];   // handler's place, measured round the sheep from the dog
  const WHIP_REACH = 24 * DEG;        // held out, the whip stretches the shoulder place back this far
  const REACH = 100 * DEG;            // past this the handler is behind the sheep
  const WALK = 3.2;                   // handler's top speed

  function create() {
    const w = createWorld();
    const spots = [[-1, -0.5], [0.9, -0.8], [0.1, 0.7]];
    w.sheep.forEach((s, i) => { s.x = spots[i][0]; s.y = spots[i][1]; });
    Object.assign(w.handler, { x: 0, y: 3.4, heading: Math.PI / 2 });
    Object.assign(w.dog, { x: 0, y: 12.4, heading: -Math.PI / 2, still: 9, crouch: 1 });
    w.mind = {
      mode: 'down',                   // down | flank | bring
      dir: 1, radius: WORK, grace: 0, head: 0, behind: 0, asked: 0, startled: 0, loose: 0,
    };
    w.lesson = { step: 0, progress: 0, lastDir: 0, moved: 0, gate: 0, cracked: false, cornered: false };
    w.whip = { out: false, crackAt: -9 };    // neutral at the side unless held out
    w.advice = { text: '', next: '', since: 0, at: -9, step: -1 };
    w.said = null;                    // { word, by, at, ok }
    w.zone = read(w);
    return w;
  }

  function flock(w) {
    let x = 0, y = 0;
    for (const s of w.sheep) { x += s.x; y += s.y; }
    return { x: x / w.sheep.length, y: y / w.sheep.length };
  }

  // Which part of the dog is the handler pressing on?
  function read(w) {
    const c = flock(w), d = w.dog, h = w.handler, m = w.mind;
    const dogAt = Math.atan2(d.y - c.y, d.x - c.x);
    const handlerAt = Math.atan2(h.y - c.y, h.x - c.x);
    const offset = wrap(handlerAt - dogAt);                 // + is clockwise of the dog
    const out = Math.hypot(h.x - c.x, h.y - c.y);
    const lead = offset * m.dir;                            // + is ahead of a moving dog
    let part;
    if (out < 0.6) part = 'none';                           // lost among the sheep
    else if (Math.abs(offset) > REACH) part = 'behind';
    else if (lead > SHOULDER[1]) part = 'head';
    else if (lead < SHOULDER[0] - (w.whip.out ? WHIP_REACH : 0)) part = 'back';
    else part = 'shoulder';
    return { c, dogAt, handlerAt, offset, lead, out, part, dogOut: Math.hypot(d.x - c.x, d.y - c.y) };
  }

  // What the space bar would say right now.
  function word(w) {
    const z = w.zone, m = w.mind;
    if (m.mode !== 'down') return 'Lie down';
    if (z.part === 'behind') return 'Walk up';
    if (z.out < 0.6 || Math.abs(z.offset) < 9 * DEG) return null;      // not blocking a side
    return z.offset > 0 ? 'Away' : 'Come by';
  }

  function speak(w) {
    const m = w.mind, z = w.zone, said = word(w);
    let ok = true;
    if (!said) ok = false;
    else if (said === 'Walk up') { m.mode = 'bring'; w.lesson.moved = 0; }
    else if (said === 'Lie down' && w.whip.out) ok = false;   // whip out says go, not stop
    else if (said === 'Lie down') {
      if (m.mode === 'bring' || z.part === 'head') m.mode = 'down';
      else if (z.part === 'shoulder' && z.dogOut > PRESSURE) m.asked = 0.9;
      else ok = false;                                      // too wound up to listen
    } else {
      m.mode = 'flank';
      m.dir = said === 'Come by' ? 1 : -1;
      m.radius = Math.max(z.dogOut, WORK - 1);
      m.grace = 1.6;                                        // time to walk to the shoulder
      m.head = m.behind = m.asked = 0;
    }
    if (m.mode === 'down') m.asked = 0;
    w.said = { word: said || 'Which way?', at: w.time, ok };
    return ok;
  }

  // A crack of the whip: noise, never a blow. From the shoulder it sends him out wide;
  // from anywhere else it only checks him for a moment, long enough to get to the shoulder.
  function crack(w) {
    const m = w.mind, z = w.zone;
    w.whip.crackAt = w.time;
    w.said = { word: 'Go back', at: w.time, ok: true };
    if (m.mode === 'down') {                                // any whip movement sets him off
      m.mode = 'flank';
      m.dir = Math.abs(z.offset) > 9 * DEG ? (z.offset > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
      m.radius = Math.max(z.dogOut, WORK - 1); m.grace = 1.6; m.head = m.behind = 0;
      w.said.word = 'He was lying down!'; w.said.ok = false;
      return;
    }
    m.asked = 0; m.startled = 2.2; m.loose = 0;             // a pause to get back to his shoulder
    m.radius = z.part === 'shoulder' ? WORK : Math.min(WORK, Math.max(m.radius, z.dogOut) + 3);
    m.grace = Math.max(m.grace, 2.4);
    if (z.part === 'shoulder' && z.dogOut < PRESSURE + 0.8) w.lesson.cracked = true;
  }

  // The dog's own decisions, given back as a direction and a speed.
  function think(w, dt) {
    const m = w.mind, d = w.dog, h = w.handler, z = w.zone;
    if (m.mode === 'down') return { x: 0, y: 0 };
    m.grace = Math.max(0, m.grace - dt);
    m.startled = Math.max(0, m.startled - dt);

    if (m.mode === 'bring') {
      if (Math.abs(z.offset) < 65 * DEG && z.out > 0.6) {   // handler stepped between: open up
        m.mode = 'flank'; m.dir = z.offset > 0 ? -1 : 1;
        m.radius = Math.max(z.dogOut, PRESSURE + 1); m.grace = 1.2; m.head = m.behind = 0;
      } else {
        // Keep the sheep between itself and the handler, and walk them over.
        const error = wrap(z.handlerAt + Math.PI - z.dogAt);
        // Sheep at the handler's feet: job done, so he stands and holds them there.
        if (z.out < 2.2 && (z.out < 1.2 || Math.abs(error) < 0.6)) return { x: 0, y: 0 };
        const turn = clamp(error, -0.45, 0.45);
        const r = Math.abs(error) > 0.6 ? Math.max(z.dogOut - 1.5, 6) : 4.4;
        const a = z.dogAt + turn;
        return headFor(w, z.c.x + Math.cos(a) * r, z.c.y + Math.sin(a) * r, Math.abs(error) > 0.6 ? 6 : z.dogOut > 6.5 ? 4 : 2.6);
      }
    }

    // Circling. The handler's place decides how wide it runs.
    let speed = 5.4;
    m.behind = z.part === 'behind' ? m.behind + dt : 0;
    if (z.part === 'shoulder') {
      m.loose = 0;
      // In the whip lesson he leans in on you, and standing right is not quite enough.
      const leaning = LESSONS[w.lesson.step].leans && !w.lesson.cracked;
      m.radius = leaning ? Math.max(5.2, m.radius - 1.2 * dt) : Math.min(WORK, m.radius + 2 * dt);
      m.head = 0;
    } else if (z.part === 'head') {
      m.head += dt; speed = m.head < 0.4 ? 3 : 1;            // blocked: he hesitates, waiting to be told
      if (m.head > 1.8) {                                   // not told to stop: turns back
        m.dir = -m.dir; m.head = 0; m.grace = 1.6;
      }
    } else if (z.part === 'back') {
      // He drifts in gently at first, and faster the longer he is let.
      m.head = 0; m.loose += dt;
      if (!m.grace) m.radius = Math.max(2.4, m.radius - clamp(m.loose / 3, 0.3) * 2.8 * dt);
    } else if (z.part === 'none') {
      m.radius = Math.max(4, m.radius - 0.6 * dt);
    }
    // Nobody in the way: a settled dog brings the sheep, a hot one just keeps coming.
    if (m.behind > 0.5 && m.radius > 5) m.mode = 'bring';
    else if (z.part === 'behind') m.radius = Math.max(2.4, m.radius - 0.8 * dt);
    if (m.asked > 0) {
      m.asked -= dt; speed = 2.2;
      if (m.asked <= 0 || z.part === 'head') { m.mode = 'down'; m.asked = 0; return { x: 0, y: 0 }; }
    }
    speed += 2.2 * clamp((PRESSURE - z.dogOut) / 3);        // the tighter, the hotter
    speed = Math.min(speed, 1.6 * Math.max(z.dogOut, 2.6));  // but small circles are slow ones
    if (m.startled) speed = Math.min(speed, 0.45 * Math.max(z.dogOut, 5));  // easy to catch up with
    let a = z.dogAt + m.dir * clamp(3 / Math.max(z.dogOut, 1), 0.3, 0.8);
    // Momentum swings him wide on a small circle, so there he steers inside it.
    const swing = m.radius < PRESSURE ? clamp(z.dogOut - m.radius, 0, 1.6) : 0;
    const r = Math.max(1, m.radius - swing);
    // Sheep against the fence leave him no room on his circle: follow the fence round
    // behind them and peel them off it, instead of stopping there.
    let x, y;
    for (let i = 0; i < 12; i++, a += m.dir * 0.2) {
      x = z.c.x + Math.cos(a) * r; y = z.c.y + Math.sin(a) * r;
      const k = Math.min(1, (PEN - 0.8) / Math.hypot(x, y));
      x *= k; y *= k;
      if (k === 1 || Math.hypot(x - d.x, y - d.y) > 2) break;
    }
    return headFor(w, x, y, speed);
  }

  function headFor(w, x, y, speed) {
    const r = Math.hypot(x, y), max = PEN - 0.8;
    if (r > max) { x *= max / r; y *= max / r; }
    let dx = x - w.dog.x, dy = y - w.dog.y;
    const far = Math.hypot(dx, dy);
    if (far < 0.35) return { x: 0, y: 0 };
    dx /= far; dy /= far;
    const hx = w.dog.x - w.handler.x, hy = w.dog.y - w.handler.y, hd = Math.hypot(hx, hy) || 0.001;
    const shy = 1.2 * clamp((2.2 - hd) / 1.2);              // gives the handler some room
    dx += (hx / hd) * shy; dy += (hy / hd) * shy;
    return { x: dx, y: dy, speed: speed * clamp(far / 1.2, 0.3) };
  }

  function moveHandler(w, input, dt) {
    const h = w.handler, len = Math.hypot(input.x, input.y), k = Math.min(1, 9 * dt);
    const pace = WALK / Math.max(1, len);                   // a stick pushed halfway walks slower
    h.vx += (input.x * pace - h.vx) * k;
    h.vy += (input.y * pace - h.vy) * k;
    h.x += h.vx * dt; h.y += h.vy * dt;
    h.speed = Math.hypot(h.vx, h.vy);
    h.gait += h.speed * dt * 4;
    h.heading = turnTo(h.heading, Math.atan2(w.dog.y - h.y, w.dog.x - h.x), 6 * dt);  // eyes on the dog
  }

  // ---------- lessons ----------
  const GATES = Array.from({ length: 12 }, (_, i) => {
    const t = Math.PI / 2 + ((i + 1) / 12) * Math.PI * 2;
    return { x: 6.5 * Math.cos(t), y: 6.5 * Math.sin(t) * Math.cos(t) };
  });
  const lieFirst = (w) => (w.whip.out ? 'Whip down first. Moving it tells him to go.'
    : w.mind.mode === 'bring' || w.zone.part === 'head' ? 'Now tell him to lie down.' : 'Get ahead of him, to his head, and lie him down.');

  // He is lying down when the lesson needs him circling.
  const sendAgain = (w) => (word(w) === 'Walk up' ? 'He is waiting. Come round to his side of the sheep, then send him.'
    : word(w) ? `He is waiting. Say “${word(w)}” to send him off again.` : 'He is waiting. Step to one side and send him off again.');

  const LESSONS = [
    {
      title: 'Send him',
      hint: (w) => (word(w) ? `You are blocking one side, so he will take the other. Say “${word(w)}”.`
        : 'Step left or right to block the way you do not want him to go.'),
      done: (w) => w.mind.mode === 'flank',
    },
    {
      title: 'Stay at his shoulder', circling: true,
      hint: (w) => (w.mind.mode === 'down' ? sendAgain(w) : {
        shoulder: w.zone.dogOut < PRESSURE ? 'Good, stay there. Your shoulder pressure is pushing him back out.'
          : 'Good. Keep walking round with him, between him and the sheep.',
        head: 'Too far ahead: that stops or turns him. Let him catch up.',
        back: w.zone.dogOut < 5 ? 'He is in tight. Crack the whip to check him, then get to his shoulder.'
          : 'You are behind him, so he is cutting in. Hurry up to his shoulder.',
        behind: 'The sheep are between you. Get back on the dog’s side.',
        none: 'Step out of the sheep, towards the dog.',
      }[w.zone.part]),
      laps: 2,
    },
    {
      title: 'Whip and “go back”', circling: true,
      leans: true,
      hint: (w) => (w.lesson.cracked ? 'That moved him out. The noise asks for room; it never touches him.'
        : w.mind.mode !== 'flank' ? LESSONS[1].hint(w)
          : w.zone.part === 'back' && w.zone.dogOut < 5 ? LESSONS[1].hint(w)
          : w.zone.part !== 'shoulder' ? 'He is getting tight. Be at his shoulder before you crack the whip.'
            : w.zone.dogOut > PRESSURE + 0.5 ? 'He has started leaning in. Stay at his shoulder and watch the inner ring.'
              : 'Too tight. Crack the whip now.'),
      done: (w) => w.lesson.cracked && w.zone.dogOut > 8,
    },
    {
      title: 'Lie him down', circling: true,
      hint: lieFirst,
      done: (w) => w.mind.mode === 'down',
    },
    {
      title: 'Now the other way',
      hint: (w) => {
        if (w.mind.mode !== 'down') return w.mind.dir === w.lesson.lastDir ? 'Same way as before. Step to his head to turn him.' : LESSONS[1].hint(w);
        const need = w.lesson.lastDir > 0 ? 'Away' : 'Come by';
        return word(w) === need ? `That is the side to block. Say “${need}”.` : `Block the other side this time, to send him “${need}”.`;
      },
      laps: 1, other: true,
    },
    {
      title: 'Give him the sheep',
      hint: (w) => {
        const m = w.mind;
        if (m.mode === 'flank') return lieFirst(w);
        if (m.mode === 'down') {
          return w.zone.part === 'behind' ? 'Say “Walk up” and let him come.' : 'This is his reward. Walk round behind the sheep, so they are between you.';
        }
        return w.lesson.moved < 4 && w.lesson.cornered ? 'You are out of room. Walk back towards the middle, he will bring them after you.'
          : w.lesson.moved < 4 ? 'Walk backwards, away from him. He brings them to you.' : 'Well done, both of you. Lie him down.';
      },
      progress: (w) => w.lesson.moved / 4,
      done: (w) => w.lesson.moved >= 4 && w.mind.mode === 'down',
    },
    {
      title: 'Figure of eight',
      hint: (w) => (w.mind.mode === 'bring' && w.zone.out > 4 ? 'Wait for the sheep, let him bring them up to you.'
        : w.mind.mode === 'bring' ? 'Back along the dots. He swings side to side to keep the sheep coming to you.'
        : w.mind.mode === 'down' ? (w.zone.part === 'behind' ? 'Say “Walk up”.' : 'Walk round behind the sheep, so they are between you.')
          : 'You stepped between them. Get behind the sheep and he will bring them.'),
      progress: (w) => w.lesson.gate / GATES.length,
      done: (w) => w.lesson.gate >= GATES.length,
    },
    {
      title: 'End on a good note', circling: true,
      hint: (w) => (w.mind.mode === 'bring' && !w.whip.out ? 'He did well. Lie him down.' : lieFirst(w)),
      done: (w) => w.mind.mode === 'down',
    },
    { title: 'Free practice', hint: () => 'That is a full session. Keep working him, or start a new session.' },
  ];

  function teach(w, before, dt) {
    const l = w.lesson, z = w.zone, m = w.mind, L = LESSONS[l.step];
    const good = m.mode === 'flank' && z.part === 'shoulder' && z.dogOut > PRESSURE;
    if (L.laps && good && !(L.other && m.dir === l.lastDir)) {
      l.progress += Math.max(0, wrap(z.dogAt - before.dogAt) * m.dir) / (L.laps * Math.PI * 2);
    }
    // Out of room at the fence; stays so until the handler is well back in the pen.
    const far = Math.hypot(w.handler.x, w.handler.y);
    l.cornered = far > PEN - 3 || (l.cornered && far > 5);
    if (L.progress) l.progress = clamp(L.progress(w));
    if (m.mode === 'bring') l.moved += Math.hypot(z.c.x - before.c.x, z.c.y - before.c.y);
    if (L.title === 'Figure of eight' && m.mode === 'bring') {
      const g = GATES[l.gate];
      if (g && Math.hypot(w.handler.x - g.x, w.handler.y - g.y) < 1.5 && z.out < 4 && z.part === 'behind') l.gate++;
    }
    if (L.laps ? l.progress >= 1 : L.done && L.done(w)) {
      if (L.title === 'Lie him down') l.lastDir = m.dir;
      l.step++; l.progress = 0; l.moved = 0; l.gate = 0; l.cracked = false;
      l.wonAt = w.time;
    }
  }

  // Set the pen up afresh for a lesson, so the player can repeat one, skip one or go back.
  function goTo(w, step) {
    Object.assign(w, create());
    w.lesson.step = clamp(step, 0, LESSONS.length - 1);
    w.lesson.lastDir = 1;
    if (!LESSONS[w.lesson.step].circling) return;
    // He is already on the move, with the handler at his shoulder.
    Object.assign(w.dog, { x: 0, y: 9.4, heading: Math.PI, still: 0, crouch: 0 });
    Object.assign(w.mind, { mode: 'flank', dir: 1, radius: WORK, grace: 1.6 });
    w.zone = read(w);
  }

  // input: { x, y, whip } walks the handler and holds the whip out; say: space went down.
  function step(w, input, say, dt) {
    const before = w.zone;
    if (input.whip && !w.whip.out) crack(w);
    w.whip.out = !!input.whip;
    if (say) speak(w);
    moveHandler(w, input, dt);
    Sim.step(w, think(w, dt), dt);
    w.zone = read(w);
    teach(w, before, dt);
    advise(w);
  }

  // The hint on show. It stays long enough to read, and ignores a moment's change of mind.
  function advise(w) {
    const a = w.advice, now = LESSONS[w.lesson.step].hint(w);
    if (now !== a.next) { a.next = now; a.since = w.time; }
    const read = w.time - a.at > 1.8 && w.time - a.since > 0.3;
    if (a.step !== w.lesson.step || (a.next !== a.text && read)) {
      a.step = w.lesson.step; a.text = a.next; a.at = w.time;
    }
  }

  globalThis.Training = { create, step, goTo, word, LESSONS, GATES, PRESSURE, WORK, SHOULDER, WHIP_REACH, REACH, DEG };
})();
