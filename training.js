// The round-pen lesson: the player is the handler, the dog thinks for itself and answers
// to where the handler stands. No drawing in here. Angles run clockwise on screen, so
// direction +1 is "come by" (clockwise round the sheep) and -1 is "away".
(function () {
  'use strict';
  const { PEN, createWorld, fence, clamp, wrap, turnTo } = Sim;
  const DEG = Math.PI / 180;

  const PRESSURE = 6.5;               // inside this the sheep feel the dog
  const WORK = 9.6;                   // where a dog held off by the shoulder settles
  const SHOULDER = [-24 * DEG, 28 * DEG];   // handler's place, measured round the sheep from the dog
  const WHIP_REACH = 24 * DEG;        // held out, the whip stretches the shoulder place back this far
  const LEAN = 24 * DEG;              // for a dog learning the words, this far aside counts as blocking
  const REACH = 100 * DEG;            // past this the handler is behind the sheep
  const WALK = 3.2;                   // handler's top speed

  const EXIT = { x: -(PEN - 0.7), y: -1.5 }; // inside the gate, where you lead him out

  // The field for the outrun: the dog starts at six o'clock, the sheep graze up the middle.
  const FIELD = { r: 17, long: 8 };
  const HOME = { x: 0, y: 18 }, START = { x: 0, y: 20 }, FAR = { x: 0, y: -6 };

  // The pen set up for a lesson. In the first one you still have to walk to the sheep.
  function create(step = 0, rep = 0) {
    const w = createWorld(), L = LESSONS[step], sheepAt = L.outrun ? FAR : { x: 0, y: 0 };
    const spots = [[-1, -0.5], [0.9, -0.8], [0.1, 0.7]];
    if (L.field) w.pen = { ...FIELD };
    w.parked = !!L.outrun;
    w.sheep.forEach((s, i) => { s.x = sheepAt.x + spots[i][0]; s.y = sheepAt.y + spots[i][1]; });
    Object.assign(w.handler, { x: 0, y: LESSONS[step].restless ? 10.1 : 3.4, heading: Math.PI / 2 });
    Object.assign(w.dog, { x: 0, y: 12.4, heading: -Math.PI / 2, still: 9, crouch: 1 });
    if (L.outrun) {
      w.handler.y = FAR.y + L.outrun[rep].stand;
      Object.assign(w.dog, START);
    }
    w.mind = {
      mode: 'down',                   // down | flank | bring | leash
      dir: 1, radius: WORK, grace: 0, head: 0, behind: 0, startled: 0, loose: 0,
      itch: 0,                        // lying down, but thinking about getting up
      sent: -9, thanked: false, happy: 0,
      asked: 0, wrong: false, helped: false, checked: false, counted: false,   // sent by voice: which word, and how he took it
      told: -9, times: 0, slowed: 0,  // “lie down” unheeded: when last, how often in a row, and how long it slows him
      press: 0, open: 0,              // in the figure of eight: you stepping at him, and him giving way
      run: null,                      // an outrun under way: { from, turned, r0, cut, bad }
    };
    w.lesson = {
      step, progress: 0, lastDir: step ? 1 : 0, moved: 0, gate: 0, cracked: false, cornered: false,
      knows: { 1: L.voice ? L.voice.knows : 0, [-1]: L.voice ? L.voice.knows : 0 },    // how well he knows each word, 0 to 1
      alone: { 1: 0, [-1]: 0 }, right: 0, flip: Math.random() < 0.5 ? 1 : -1, puzzled: 0,
      rep, sent: false, went: 0, gathered: false, lapped: false,
      brought: false, push: false,    // sheep delivered; time to step in on the dog
      eight: null,                    // which way round the figure of eight lies
      heat: 0, reset: false, resets: 0, calm: 0,
      eased: 0, ways: { 1: 0, [-1]: 0 }, wrongSide: -9,   // pushed out wide again; once round each way; sent from behind
    };
    w.whip = { out: false, crackAt: -9 };    // neutral at the side unless held out
    w.advice = { text: '', next: '', since: 0, at: -9, step: -1 };
    w.said = null;                    // { word, by, at, ok }
    w.zone = read(w);
    if (L.two) LevelTwo.setup(w);
    return w;
  }

  // Level 2 has a brain, words and lesson steps of its own: see level2.js.
  const two = (w) => LESSONS[w.lesson.step].two;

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
    // Sheep against the fence leave no place behind them: there, beside them is far enough.
    const pinned = fence(w, c.x - Math.cos(dogAt) * 1.8, c.y - Math.sin(dogAt) * 1.8).gap < 0.6;
    let part;
    if (out < 0.6) part = 'none';                           // lost among the sheep
    else if (Math.abs(offset) > (pinned ? 72 * DEG : REACH)) part = 'behind';
    else if (lead > SHOULDER[1]) part = 'head';
    else if (lead < SHOULDER[0] - (w.whip.out ? WHIP_REACH : 0)) part = 'back';
    else part = 'shoulder';
    return { c, dogAt, handlerAt, offset, lead, out, part, dogOut: Math.hypot(d.x - c.x, d.y - c.y) };
  }

  // What the space bar would say right now.
  function word(w) {
    const z = w.zone, m = w.mind;
    if (two(w)) return LevelTwo.word(w);
    if (m.mode === 'leash') return 'Good boy';
    const L = LESSONS[w.lesson.step];
    if (m.mode === 'flank' && m.wrong) return m.checked ? 'Lie down' : 'No';
    if (m.mode === 'flank' && L.voice && !L.free) return m.asked && !m.thanked ? 'Good boy' : 'Lie down';
    if (m.mode === 'flank' && m.run && (m.run.bad || m.run.turned > ROUND)) return 'Lie down';
    if (m.mode === 'flank' && L.outrun && !m.run) return 'Lie down';       // the outrun is spoilt: start over
    if (m.mode === 'flank' && m.run) return z.part === 'head' ? 'Lie down' : 'Good boy';
    if (m.mode === 'flank') {
      const justSent = !m.thanked && w.time - m.sent < 3 && z.part !== 'head';
      return justSent || (z.part === 'shoulder' && z.dogOut > PRESSURE) ? 'Good boy' : 'Lie down';
    }
    if (m.mode === 'bring' || LESSONS[w.lesson.step].restless) return 'Lie down';
    if (w.lesson.brought && LESSONS[w.lesson.step].leash && toDog(w) < 2.2) return 'Leash on';
    if (L.outrun && waiting(w)) return null;
    if (z.part === 'behind') return 'Walk up';
    if (z.out < 0.6 || !blocking(z, L.voice)) return null;
    return z.offset > 0 ? 'Away' : 'Come by';
  }

  // Far enough to one side to shut it off: by angle close to the sheep, by paces further out.
  // A dog who is learning the words is not swayed by half a step.
  const blocking = (z, voice) => Math.abs(z.offset) >= (voice ? LEAN : 9 * DEG) || (Math.abs(z.offset) < 1 && Math.abs(Math.sin(z.offset)) * z.out > (voice ? 1.3 : 0.8));

  // What still has to happen before he can be sent on, or brought up from, an outrun.
  function waiting(w) {
    const l = w.lesson, z = w.zone, plan = LESSONS[l.step].outrun[l.rep];
    if (l.gathered) return z.part === 'behind' ? null : 'back';
    if (l.sent) return 'again';
    if (z.part === 'behind' || z.out < plan.stand - 2) return 'stand';
    if (plan.other && blocking(z) && (z.offset > 0 ? -1 : 1) === l.lastDir) return 'other';
    return null;
  }
  // On the command button when there is no command to give.
  const prompt = (w) => ({ stand: 'Go to the ring', other: 'Other side', back: 'Walk back', again: 'Wait' }[
    w.mind.mode === 'down' && LESSONS[w.lesson.step].outrun ? waiting(w) : ''] || 'Block a side');

  const toDog = (w) => Math.hypot(w.handler.x - w.dog.x, w.handler.y - w.dog.y);

  // Both words are open to you, whichever side you stand on.
  const canAsk = (w) => !!LESSONS[w.lesson.step].voice && w.mind.mode === 'down' && w.zone.part !== 'behind' && w.zone.out > 0.6;

  function send(w, dir) {
    const m = w.mind, z = w.zone;
    m.mode = 'flank';
    m.dir = dir;
    m.radius = Math.max(z.dogOut, WORK - 1);
    m.grace = 1.6;                                          // time to walk to the shoulder
    m.head = m.behind = 0;
    m.sent = w.time; m.thanked = false;
    m.asked = 0; m.wrong = m.helped = m.checked = m.counted = false;
    m.run = w.pen.long && z.dogOut > 14 ? { from: z.dogAt, turned: 0, r0: z.dogOut, cut: 0, bad: false } : null;
  }

  // Sent by voice. Where you stand still speaks louder than the word; with nothing to go
  // by but the word, he does as well as he knows it.
  function ask(w, dir) {
    const m = w.mind, l = w.lesson, z = w.zone, said = dir > 0 ? 'Come by' : 'Away';
    const body = blocking(z, true) ? (z.offset > 0 ? -1 : 1) : 0, knows = l.knows[dir], luck = Math.random();
    const goes = body || (luck < knows ? dir : knows < 0.2 || luck < knows + 0.6 * (1 - knows) ? 0 : -dir);
    w.said = { word: said, at: w.time, ok: !!goes };
    l.puzzled = goes ? 0 : dir;
    if (!goes) return false;
    send(w, goes);
    m.asked = dir; m.wrong = goes !== dir; m.helped = !!body;
    return true;
  }

  function speak(w, say) {
    if (two(w)) return LevelTwo.speak(w, say);
    const m = w.mind, z = w.zone, said = word(w);
    if (say === 'Come by' || say === 'Away') {
      if (canAsk(w)) return ask(w, say === 'Come by' ? 1 : -1);
      if (m.mode === 'down' && z.part === 'behind') { w.said = { word: say, at: w.time, ok: false }; w.lesson.wrongSide = w.time; }
      return false;
    }
    if (LESSONS[w.lesson.step].voice && (said === 'Come by' || said === 'Away')) return ask(w, said === 'Come by' ? 1 : -1);
    let ok = true;
    if (!said) ok = false;
    else if (said === 'Good boy') { m.thanked = true; m.happy = 6; }      // he relaxes and holds his distance longer
    else if (said === 'No') { m.checked = true; m.startled = 2.2; }       // it stops him in his tracks, no more
    else if (said === 'Leash on') m.mode = 'leash';
    else if (said === 'Walk up') { m.mode = 'bring'; w.lesson.moved = 0; }
    else if (said === 'Lie down' && w.whip.out) ok = false;   // whip out says go, not stop
    else if (said === 'Lie down') {
      // He hears it at his head. Wound up in tight it takes saying three times, calmly, and on
      // a spoilt outrun, where he may be far off, twice.
      // By the time he learns the words, he listens from anywhere as long as he is calm.
      const L = LESSONS[w.lesson.step], calm = m.checked || (L.voice && z.dogOut > PRESSURE);
      const since = w.time - m.told, needs = (m.run ? m.run.bad : L.outrun) ? 1 : z.dogOut < PRESSURE ? 2 : 99;
      if (since > 5) m.times = 0;
      if (m.mode !== 'flank' || calm || (m.times >= needs && since > 0.4) || z.part === 'head' || (m.run && m.run.turned > ROUND)) { m.mode = 'down'; m.itch = 0; }
      else {                                                // too wound up to listen, but it slows him
        ok = false; m.slowed = 2.5;
        if (since > 0.4) { m.times++; m.told = w.time; }
      }
    } else send(w, said === 'Come by' ? 1 : -1);
    w.said = { word: said || 'Which way?', at: w.time, ok };
    return ok;
  }

  // A crack of the whip: noise, never a blow. From the shoulder it sends him out wide;
  // from anywhere else it only checks him for a moment, long enough to get to the shoulder.
  function crack(w) {
    const m = w.mind, z = w.zone;
    if (two(w)) return LevelTwo.speak(w, 'Go back');       // by now the words are enough
    w.whip.crackAt = w.time;
    w.said = { word: 'Go back', at: w.time, ok: true };
    if (m.mode === 'down') {                                // any whip movement sets him off
      m.mode = 'flank';
      m.dir = Math.abs(z.offset) > 9 * DEG ? (z.offset > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
      m.radius = Math.max(z.dogOut, WORK - 1); m.grace = 1.6; m.head = m.behind = 0;
      w.said.word = 'He was lying down!'; w.said.ok = false;
      return;
    }
    m.thanked = false; m.startled = 2.2; m.loose = 0;             // a pause to get back to his shoulder
    if (m.run) m.run.cut = z.part === 'shoulder' ? 0 : Math.max(0, m.run.cut - 0.5);
    m.radius = z.part === 'shoulder' ? WORK : Math.min(WORK, Math.max(m.radius, z.dogOut) + 3);
    m.grace = Math.max(m.grace, 2.4);
    if (z.part === 'shoulder' && z.dogOut < PRESSURE + 0.8) w.lesson.cracked = true;
  }

  // The dog's own decisions, given back as a direction and a speed.
  function think(w, dt) {
    const m = w.mind, d = w.dog, h = w.handler, z = w.zone;
    if (two(w)) return LevelTwo.think(w, dt);
    if (m.mode === 'down') {
      // Early on his stay does not last. He gets up, and goes if nobody reminds him.
      if (LESSONS[w.lesson.step].restless) m.itch += 0.5 * dt; else m.itch = 0;
      if (m.itch > 1) d.still = 0;
      if (m.itch > 3) { m.mode = 'flank'; m.dir = z.offset > 0 ? -1 : 1; m.radius = WORK; m.grace = 1; m.head = m.behind = m.itch = 0; }
      return { x: 0, y: 0 };
    }
    if (m.mode === 'leash') {                               // at heel
      const dx = h.x - d.x, dy = h.y - d.y, far = Math.hypot(dx, dy);
      return far < 1.3 ? { x: 0, y: 0 } : { x: dx, y: dy, speed: Math.min(4, 2.5 * far) };
    }
    m.happy = Math.max(0, m.happy - dt);
    m.grace = Math.max(0, m.grace - dt);
    m.startled = Math.max(0, m.startled - dt);
    m.slowed = Math.max(0, m.slowed - dt);

    if (m.mode === 'bring') {
      const L = LESSONS[w.lesson.step];
      if (!L.eight && Math.abs(z.offset) < 65 * DEG && z.out > 0.6) {   // handler stepped between: open up
        m.mode = 'flank'; m.dir = z.offset > 0 ? -1 : 1;
        m.radius = Math.max(z.dogOut, PRESSURE + 1); m.grace = 1.2; m.head = m.behind = 0;
      } else {
        // Keep the sheep between itself and the handler, and walk them over.
        const error = wrap(z.handlerAt + Math.PI - z.dogAt);
        if (L.eight) {
          const turned = corner(w, error, dt);
          if (turned) return turned;
        }
        return fetch(w, error);
      }
    }

    if (m.run) return outrun(w, dt);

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
        m.dir = -m.dir; m.head = 0; m.grace = 1.6; m.asked = 0; m.wrong = false;
      }
    } else if (z.part === 'back') {
      // He drifts in gently at first, and faster the longer he is let.
      m.head = 0; m.loose += dt;
      if (!m.grace) m.radius = Math.max(2.4, m.radius - clamp(m.loose / 3, 0.3) * (m.happy ? 1.4 : 2.8) * (LESSONS[w.lesson.step].excited || 1) * dt);
    } else if (z.part === 'none') {
      m.radius = Math.max(4, m.radius - 0.6 * dt);
    }
    // Nobody in the way: a settled dog brings the sheep, a hot one just keeps coming.
    if (m.behind > 0.5 && m.radius > 5) m.mode = 'bring';
    else if (z.part === 'behind') m.radius = Math.max(2.4, m.radius - 0.8 * dt);
    speed += 2.2 * clamp((PRESSURE - z.dogOut) / 3);        // the tighter, the hotter
    speed = Math.min(speed, 1.6 * Math.max(z.dogOut, 2.6));  // but small circles are slow ones
    if (m.startled) speed = Math.min(speed, 0.45 * Math.max(z.dogOut, 5));  // easy to catch up with
    if (m.slowed) speed = Math.min(speed, 0.45 * Math.max(z.dogOut, 5));
    let a = z.dogAt + m.dir * clamp(3 / Math.max(z.dogOut, 1), 0.3, 0.8);
    // Momentum swings him wide on a small circle, so there he steers inside it.
    const swing = m.radius < PRESSURE ? clamp(z.dogOut - m.radius, 0, 1.6) : 0;
    const r = Math.max(1, m.radius - swing);
    // Sheep against the fence leave him no room on his circle: follow the fence round
    // behind them and peel them off it, instead of stopping there.
    let x, y;
    for (let i = 0; i < 12; i++, a += m.dir * 0.2) {
      x = z.c.x + Math.cos(a) * r; y = z.c.y + Math.sin(a) * r;
      const p = inside(w, x, y), free = p.x === x && p.y === y;
      x = p.x; y = p.y;
      if (free || Math.hypot(x - d.x, y - d.y) > 2) break;
    }
    return headFor(w, x, y, speed);
  }

  function fetch(w, error) {
    const z = w.zone;
    // Sheep at the handler's feet: job done, so he stands and holds them there.
    if (z.out < 2.2 && (z.out < 1.2 || Math.abs(error) < 0.6)) return { x: 0, y: 0 };
    const turn = clamp(error, -0.45, 0.45);
    const r = Math.abs(error) > 0.6 ? Math.max(z.dogOut - 1.5, 6) : 4.4;
    const a = z.dogAt + turn;
    return headFor(w, z.c.x + Math.cos(a) * r, z.c.y + Math.sin(a) * r, Math.abs(error) > 0.6 ? 6 : z.dogOut > 6.5 ? 4 : 2.6);
  }

  const astray = (w) => Math.abs(w.zone.offset) < 75 * DEG && !w.lesson.push;       // you are on his side of the sheep
  // Round the end of a loop in the figure of eight he cuts the corner, and stays on the inside.
  // Step towards him and he opens out, wide round the sheep to twelve o'clock.
  function corner(w, error, dt) {
    const m = w.mind, l = w.lesson, z = w.zone, d = w.dog, h = w.handler;
    m.open = Math.abs(error) < 0.35 ? 0 : Math.max(0, m.open - dt);
    if (l.push) {
      const far = Math.hypot(d.x - h.x, d.y - h.y) || 1, towards = (h.vx * (d.x - h.x) + h.vy * (d.y - h.y)) / far;
      m.press = towards > 0.8 ? m.press + dt : Math.max(0, m.press - dt);
      if (m.press > 0.35) { l.push = false; m.press = 0; m.open = 4; }
    }
    if (m.open || astray(w)) {                              // wide round to the far side of the sheep, along the fence if need be
      const r = clamp(z.dogOut, 7, 9), far = Math.abs(error);
      let p;
      for (let turn = 0.5; ; turn += 0.15) {
        const a = z.dogAt + Math.sign(error) * Math.min(turn, far);
        p = inside(w, z.c.x + Math.cos(a) * r, z.c.y + Math.sin(a) * r);
        if (turn >= far || Math.hypot(p.x - d.x, p.y - d.y) > 2) break;
      }
      return headFor(w, p.x, p.y, 6.5);
    }
    if (!l.push && l.gate % 8 < 4) return null;
    return headFor(w, z.c.x + Math.cos(z.dogAt) * 5.2, z.c.y + Math.sin(z.dogAt) * 5.2, 2);
  }

  // The outrun. He starts out wide, swings round the sheep and comes in behind them.
  const ROUND = 150 * DEG;            // far enough round to be behind them
  const width = (r0, turned) => {
    const k = clamp(turned / (110 * DEG));
    return r0 + (WORK + 1.4 - r0) * k * k * (3 - 2 * k);
  };
  function outrun(w, dt) {
    const m = w.mind, z = w.zone, run = m.run, L = LESSONS[w.lesson.step];
    run.turned = Math.max(-0.5, run.turned + wrap(z.dogAt - (run.last ?? z.dogAt)) * m.dir);
    run.last = z.dogAt;
    if (run.turned < 120 * DEG && z.dogOut < PRESSURE) run.bad = true;
    // Shoulder pressure keeps him out. Without it a green dog cuts the corner.
    const eager = (L.outrun ? L.outrun[w.lesson.rep].eager : 0.12) * (m.happy ? 0.5 : 1);
    if (z.part === 'shoulder') run.cut = Math.max(0, run.cut - 0.8 * dt);
    else if (!m.grace && run.turned < 110 * DEG) run.cut = Math.min(1, run.cut + eager * dt);
    m.head = z.part === 'head' && run.turned < 110 * DEG ? m.head + dt : 0;
    if (m.head > 1.8) { run.bad = true; m.head = 0; }       // held up in front: he loses the idea
    // Twelve o'clock: he waits to be told, and if nobody does he starts to bring them.
    const left = Math.PI - run.turned;
    if (left < 0.12 || (left < 0.4 && w.dog.still > 0.3)) {   // or as near to it as the fence lets him
      m.wait = (m.wait || 0) + dt;
      if (m.wait > 2.5 && z.part === 'behind') { m.mode = 'bring'; m.run = null; m.wait = 0; w.lesson.moved = 0; }
      if (!L.outrun && m.wait > 0.5 && z.part !== 'behind') { m.run = null; m.wait = 0; m.radius = WORK; }   // still at his shoulder: round again
      return { x: 0, y: 0 };
    }
    m.wait = 0;
    let r = width(run.r0, run.turned);
    r += (3 - r) * run.cut;
    let speed = run.bad ? 5 : 7.2;
    if (m.head) speed = 1.5;
    if (m.startled) speed = 3.5;
    if (left < 0.7) speed = Math.min(speed, 2 + 7 * left);
    // Where the fence is in his way he follows it round, instead of stopping there.
    let p;
    for (let turn = clamp(3 / z.dogOut, 0.12, 0.4), i = 0; i < 12; turn += 0.15, i++) {
      const a = z.dogAt + m.dir * Math.min(turn, left), x = z.c.x + Math.cos(a) * r, y = z.c.y + Math.sin(a) * r;
      p = inside(w, x, y);
      if ((p.x === x && p.y === y) || turn > left || Math.hypot(p.x - w.dog.x, p.y - w.dog.y) > 1.5) break;
    }
    return headFor(w, p.x, p.y, speed);
  }

  const inside = (w, x, y) => {
    const e = fence(w, x, y), over = 0.8 - e.gap;
    return over > 0 ? { x: x - e.ux * over, y: y - e.uy * over } : { x, y };
  };

  function headFor(w, x, y, speed) {
    ({ x, y } = inside(w, x, y));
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
    const L = LESSONS[w.lesson.step], brisk = L.pace || L.field ? L.pace || 1.25 : L.eight && w.mind.mode === 'bring' ? 0.6 : 1;   // walking backwards is slow
    const pace = brisk * WALK / Math.max(1, len);           // a stick pushed halfway walks slower
    h.vx += (input.x * pace - h.vx) * k;
    h.vy += (input.y * pace - h.vy) * k;
    h.x += h.vx * dt; h.y += h.vy * dt;
    h.speed = Math.hypot(h.vx, h.vy);
    h.gait += h.speed * dt * 4;
    const eyes = w.plan && w.plan.line ? w.zone.c : w.dog;                            // eyes on the dog, or ahead when they walk on together
    h.heading = turnTo(h.heading, Math.atan2(eyes.y - h.y, eyes.x - h.x), 6 * dt);
  }

  // ---------- lessons ----------
  // The figure of eight fills most of the pen. It starts in the middle, away from the dog.
  const GATES = 16;
  function eight(w, gate) {
    const l = w.lesson, z = w.zone, a = (gate / GATES) * Math.PI * 2;
    if (!l.eight) l.eight = { x: Math.cos(z.dogAt) > 0.1 ? -1 : 1, y: Math.sin(z.dogAt) > 0 ? -1 : 1 };
    return { x: l.eight.x * 9.5 * Math.sin(a), y: l.eight.y * 8.4 * Math.sin(a) * Math.cos(a) };
  }
  const lieFirst = (w) => (w.whip.out ? 'Whip down first. Moving it tells him to go.'
    : w.mind.mode === 'bring' || w.zone.part === 'head' ? 'Now tell him to lie down.'
      : w.time - w.mind.told < 2.5 ? 'He is not listening yet. Say it again, and get in front of him.' : 'Get ahead of him, to his head, and lie him down.');

  // He is lying down when the lesson needs him circling.
  const sendAgain = (w) => (word(w) === 'Walk up' ? 'He is waiting. Come round to his side of the sheep, then send him.'
    : word(w) ? `He is waiting. Say “${word(w)}” to send him off again.` : 'He is waiting. Step to one side and send him off again.');

  const atShoulder = (w) => (w.mind.mode === 'down' ? sendAgain(w)
    : !w.mind.thanked && w.time - w.mind.sent < 3 && w.zone.dogOut > PRESSURE ? 'He went the right way. Tell him “Good boy” straight away.' : {
      shoulder: w.zone.dogOut < 5 && !w.mind.startled ? 'Right there. Now crack the whip, to send him back out.'
        : w.zone.dogOut < PRESSURE ? 'Good, stay there. Your shoulder pressure is pushing him back out.'
        : 'Good. Keep walking round with him, between him and the sheep.',
      head: 'Too far ahead: that stops or turns him. Let him catch up.',
      back: w.zone.dogOut < 5 ? 'He is in tight. Get to his shoulder first, then crack the whip.'
        : 'You are behind him, so he is cutting in. Hurry up to his shoulder.',
      behind: 'The sheep are between you. Get back on the dog’s side.',
      none: 'Step out of the sheep, towards the dog.',
    }[w.zone.part]);

  // The same work again, but round the other way.
  const otherWay = (w, last) => {
    if (w.mind.mode !== 'down') return w.mind.dir === last ? 'Same way as before. Step to his head to turn him.' : atShoulder(w);
    const need = called(-last);
    return word(w) === need ? `That is the side to block. Say “${need}”.` : `Block the other side this time, to send him “${need}”.`;
  };
  const bothWays = (w) => {
    const { ways } = w.lesson, done = ways[1] >= 1 ? 1 : ways[-1] >= 1 ? -1 : 0;
    if (!done) return atShoulder(w);
    return w.mind.mode === 'flank' && w.mind.dir === done ? (w.zone.part === 'head' || w.whip.out ? lieFirst(w) : 'Well done. Now the other way: get to his head and lie him down.') : otherWay(w, done);
  };
  // He got up by himself: hold him out wide first, and only then lie him down.
  const brokeStay = (w) => (w.mind.mode === 'bring' || w.zone.part === 'head' || w.whip.out ? lieFirst(w)
    : w.lesson.eased > 1.5 ? 'Good, he is out wide. Now get to his head and lie him down.'
      : 'He broke his stay. Get to his shoulder and push him out wide.');

  // Letting him bring the sheep: used as a reward, and once more to finish.
  const reward = (w, enough) => {
    const m = w.mind, l = w.lesson;
    if (m.mode === 'flank') return lieFirst(w);
    if (m.mode === 'down') return w.zone.part === 'behind' ? 'Say “Walk up” and let him come.' : 'This is his reward. Walk round behind the sheep, so they are between you.';
    if (l.moved >= enough) return 'Well done, both of you. Lie him down.';
    return l.cornered ? 'You are out of room. Walk back towards the middle, he will bring them after you.' : 'Walk backwards, away from him. He brings them to you.';
  };

  // What the marks on the ground mean.
  const MARKS = {
    spot: 'A ring on the ground is the place to stand.',
    line: 'Your pressure, running from you to him. The dot shows which part of him you are pressing on.',
    inner: 'Pressure zone. Sheep move when he comes in here, and it turns amber while he is inside.',
    outer: 'Comfort zone. Out here he can work without upsetting them.',
    block: 'The places to stand to block a side. The bright one is the side you are blocking.',
    arrow: 'The way he is going, or will go if you send him now.',
    clock: 'Picture a clock with the sheep in the middle. “Come by” is clockwise, “Away” is counterclockwise.',
    shoulder: 'Cream: stand here to press on his shoulder. He keeps his distance.',
    head: 'Blue: too far ahead, at his head. He stops or turns back.',
    back: 'Orange: too far behind, at his back end. He comes in tight and goes for the sheep.',
    balance: 'The balance line. You are at 6 o’clock, the sheep are in the middle, and he belongs at 12.',
    eight: 'Your path, always walked backwards. The ring is where to go next.',
    push: 'Body pressure: step this way, towards him, and he opens out along the dashed line. Then let go.',
    exit: 'The way out, once he is on the leash.',
    path: 'His outrun: wide round the sheep, from 6 o’clock to 12, without ever crossing in front of you.',
    home: 'The 6 o’clock spot, where he started. Walk back here and he brings the sheep to you.',
  };

  const LESSONS = [
    {
      title: 'Walk to the sheep', restless: true,
      why: 'You are the handler. Your dog is lying at the fence.',
      points: [
        '**Walk backwards** to the sheep.',
        '**Keep your eyes on him.**',
        '**Stay between** him and the sheep, so he cannot run straight in.',
      ],
      hint: (w) => (w.mind.mode !== 'down' ? brokeStay(w)
        : w.mind.itch > 1 ? 'He is getting up! Tell him to lie down again.'
          : Math.abs(w.zone.offset) > 35 * DEG && w.zone.out < 5 ? 'Stay between him and the sheep.'
            : 'Walk straight back to the sheep. If he starts to get up, tell him to lie down.'),
      progress: (w) => 1 - (w.zone.out - 3.6) / 6.5,
      done: (w) => w.mind.mode === 'down' && w.mind.itch <= 1 && w.zone.out < 3.6 && Math.abs(w.zone.offset) < 35 * DEG,
    },
    {
      title: 'Send him',
      why: 'Your body shows him the way, and he learns the word with it.',
      points: [
        '**Block the side** you do not want.',
        '**Say the word**, and he goes round the other way.',
        '**Praise him at once** when he goes right. That is how he knows.',
      ],
      hint: (w) => (w.mind.mode === 'down' ? (word(w) === 'Walk up' ? sendAgain(w)
        : word(w) ? `You are blocking one side, so he will take the other. Say “${word(w)}”.`
          : 'Step left or right to block the way you do not want him to go.')
        : word(w) === 'Good boy' ? 'That is it! Praise him now: say “Good boy”.'
          : w.zone.dogOut < 5 ? atShoulder(w) : 'Get to his shoulder, then praise him.'),
      done: (w) => w.mind.mode === 'flank' && w.mind.thanked,
    },
    {
      title: 'Stay at his shoulder', circling: true,
      why: 'Where you press on him decides what he does.',
      points: [
        '**Keep walking** round with him.',
        '**Stay level** with his shoulder.',
      ],
      avoid: '**Do not fall behind.** It is the most common mistake.',
      hint: atShoulder,
      laps: 2,
    },
    {
      title: 'Whip and “go back”', circling: true, leans: true,
      why: 'The whip is a longer arm, never a punishment.',
      points: [
        '**Behind him**, it keeps him going.',
        '**If he comes in tight**, stay at his shoulder and crack it: “go back”.',
        '**Praise him** when he gives the sheep room.',
      ],
      hint: (w) => (w.mind.mode !== 'flank' ? atShoulder(w)
        : w.lesson.cracked ? (w.mind.thanked ? 'Good. Stay at his shoulder while he moves out.'
          : word(w) === 'Good boy' ? 'He gave them room. Say “Good boy”.' : 'That moved him out. Stay at his shoulder, then praise him.')
          : w.zone.part === 'back' && w.zone.dogOut < 5 ? atShoulder(w)
            : w.zone.part !== 'shoulder' ? 'He is getting tight. Be at his shoulder before you crack the whip.'
              : w.zone.dogOut > PRESSURE + 0.5 ? 'He has started leaning in. Stay at his shoulder and watch the inner ring.'
                : 'Too tight. Crack the whip now.'),
      done: (w) => w.lesson.cracked && w.mind.thanked && w.mind.mode === 'flank' && w.zone.dogOut > 8,
    },
    {
      title: 'Lie him down', circling: true,
      why: 'Two or three times round is plenty.',
      points: [
        '**Step ahead** until you reach his head.',
        '**Keep the whip still**, and say “Lie down”.',
        '**If he turns instead**, stay in front of him and say it again.',
      ],
      hint: lieFirst,
      done: (w) => w.mind.mode === 'down',
    },
    {
      title: 'Now the other way',
      why: 'Most dogs like one side better, and get tight on the other.',
      points: [
        '**Block the other side** this time.',
        '**Work both ways**, and keep him wide.',
      ],
      hint: (w) => otherWay(w, w.lesson.lastDir),
      laps: 1, other: true,
    },
    {
      title: 'Give him the sheep',
      why: 'Bringing you the sheep is the best reward you have.',
      points: [
        '**First he works well**, at a good distance.',
        '**Go behind the sheep** and say “Walk up”.',
        '**Afterwards**, go back to your place between him and the sheep.',
      ],
      avoid: '**Do not send him round** from behind the sheep. It teaches bad circles.',
      hint: (w) => (!w.lesson.brought ? reward(w, 4)
        : w.mind.mode !== 'down' ? lieFirst(w) : 'Now walk back to your place, between him and the sheep.'),
      progress: (w) => (w.lesson.brought ? 0.8 : 0.8 * clamp(w.lesson.moved / 4)),
      brings: 4,
      done: (w) => w.lesson.brought && w.mind.mode === 'down' && w.zone.out > 1 && Math.abs(w.zone.offset) < 60 * DEG,
    },
    {
      title: 'Figure of eight', eight: true,
      why: 'He learns balance: he finds the spot across from you.',
      points: [
        '**Walk backwards** along the eight. He brings the sheep.',
        '**In each loop he cuts the corner.** Step towards him to open him out.',
        '**Then let go**, and walk back through the middle.',
      ],
      hint: (w) => (w.mind.mode === 'down' ? (w.zone.part === 'behind' ? 'Say “Walk up”.' : 'Walk round behind the sheep, so they are between you.')
        : w.lesson.push ? 'He is cutting the corner. Step towards him, to open him out.'
          : w.mind.open ? 'He gives way. Let go, and walk backwards through the middle.'
            : w.mind.mode === 'bring' && astray(w) ? 'Walk on along the path. He goes round to the far side of the sheep.'
          : w.mind.mode === 'flank' ? 'Now let go: get back behind the sheep, and he will bring them.'
            : w.zone.out > 4 ? 'Wait for the sheep, let him bring them up to you.'
              : 'Walk backwards along the path. He swings side to side to keep them coming.'),
      progress: (w) => w.lesson.gate / GATES,
      done: (w) => w.lesson.gate >= GATES,
    },
    {
      title: 'End on a good note', leash: true,
      why: 'Stop while it is going well.',
      points: [
        '**Let him bring** the sheep once more.',
        '**Lie him down.**',
        '**Go to him** with the leash.',
      ],
      avoid: '**Do not call him** off the sheep. He may not come.',
      hint: (w) => (w.mind.mode === 'leash' ? 'Good dog. Walk him out through the gate on the left.'
        : !w.lesson.brought ? reward(w, 3)
          : w.mind.mode !== 'down' ? lieFirst(w)
            : toDog(w) < 2.2 ? 'Put the leash on.' : 'Leave him lying there. Walk over to him.'),
      progress: (w) => (w.mind.mode === 'leash' ? 0.8 : w.lesson.brought ? 0.6 : 0.6 * clamp(w.lesson.moved / 3)),
      brings: 3,
      done: (w) => w.mind.mode === 'leash' && Math.hypot(w.handler.x - EXIT.x, w.handler.y - EXIT.y) < 1.8,
    },
    {
      title: 'Same work, more room', field: true, excited: 1.15,
      why: 'More space makes him more excited, so teach nothing new yet.',
      points: [
        '**Once round each way**, with you at his shoulder.',
        '**Then give him the sheep.**',
      ],
      hint: (w) => (!w.lesson.lapped ? bothWays(w) : reward(w, 4)),
      progress: (w) => (w.lesson.lapped ? 0.7 + 0.3 * clamp(w.lesson.moved / 4) : 0.35 * (w.lesson.ways[1] + w.lesson.ways[-1])),
      brings: 4,
      done: (w) => w.lesson.lapped && w.lesson.brought && w.mind.mode === 'down',
    },
    {
      title: 'The first outrun', field: true,
      why: 'An outrun is the same circle, only bigger.',
      points: [
        '**Stand by the sheep**, so he cannot run straight in.',
        '**Send him**, and press on his shoulder.',
        '**When he comes round behind them**, let go and walk back to where he started.',
      ],
      outrun: [{ stand: 3.4, eager: 0.3 }],
    },
    {
      title: 'Outrun the other way', field: true,
      why: 'He needs both sides, and one is usually harder.',
      points: [
        '**Send him** round the other side.',
        '**If he runs in tight**, lie him down and start over.',
      ],
      avoid: '**Do not let him finish it wrong**, or he learns it that way.',
      outrun: [{ stand: 3.4, eager: 0.36, other: true }],
    },
    {
      title: 'Closer to him', field: true,
      why: 'Now he keeps his distance more by himself.',
      points: [
        '**Stand nearer to him**, further from the sheep.',
        '**Send him both ways** from each place.',
        '**Watch his line**, and use “go back” early.',
      ],
      outrun: [{ stand: 10, eager: 0.16 }, { stand: 10, eager: 0.16, other: true }, { stand: 17, eager: 0.1 }, { stand: 17, eager: 0.1, other: true }],
    },
    {
      title: 'From your feet', field: true,
      why: 'The finished outrun: he leaves from beside you.',
      points: [
        '**“Come by”**: he starts on your left.',
        '**“Away”**: he starts on your right.',
      ],
      avoid: '**He should never cross** in front of you.',
      outrun: [{ stand: 25, eager: 0.03 }, { stand: 25, eager: 0.03, other: true }],
    },
    {
      title: 'Say the word first', voice: { knows: 0 },
      why: 'So far your body told him. Now the word comes first.',
      points: [
        '**Say the word** before you move.',
        '**If he is unsure**, say it again and block the side.',
        '**Praise him** the moment he goes right.',
        '**If he goes wrong**, say “No”, lie him down and start over.',
      ],
      hint: (w) => voiceHint(w),
      progress: (w) => [1, -1].reduce((n, q) => n + (w.lesson.alone[q] ? 0.5 : 0.35 * w.lesson.knows[q]), 0),
      done: (w) => w.lesson.alone[1] && w.lesson.alone[-1] && w.mind.mode === 'down',
    },
    {
      title: 'Words alone', voice: { knows: 0.85, calls: 4 },
      why: 'He knows the words now. Let them do the work.',
      points: [
        '**Stand on the ring**, straight between him and the sheep.',
        '**Keep still** when you send him.',
        '**Four times**, whichever way you are asked.',
      ],
      hint: (w) => voiceHint(w),
      progress: (w) => w.lesson.right / 4,
      done: (w) => w.lesson.right >= 4 && w.mind.mode === 'down',
    },
    {
      title: 'Free practice: field', field: true, free: true, voice: { knows: 0.95 },
      why: 'Nothing to finish. Mix what you have learned.',
      points: [
        '**Work both ways**, and reward him often.',
        '**For an outrun**, lie him down well away from the sheep.',
        '**If it goes wrong**, lie him down, think, and start again calmly.',
      ],
      hint: () => 'That is a full session. Keep working him, or start a new session.',
    },
    {
      title: 'Free practice: round pen', free: true, voice: { knows: 0.95 },
      why: 'Back to the basics. Even a trained dog needs this now and then.',
      points: [
        '**Circle him** both ways.',
        '**Keep him wide.**',
        '**Give him the sheep** when he does well.',
      ],
      hint: () => 'Work him as you like, both ways round. Stop while it is going well.',
    },
  ];

  for (const L of LESSONS) if (L.outrun) L.hint = (w) => outrunHint(w);

  // The voice lessons. In the second one the game calls the side.
  const ORDER = [1, -1, -1, 1];
  const wanted = (l) => (LESSONS[l.step].voice?.calls ? (ORDER[l.right] || 0) * l.flip : 0);
  const called = (q) => (q > 0 ? 'Come by' : 'Away');
  function voiceHint(w) {
    const l = w.lesson, m = w.mind, z = w.zone, want = wanted(l), calls = LESSONS[l.step].voice.calls;
    const over = calls ? l.right >= calls : l.alone[1] && l.alone[-1];
    if (m.mode === 'bring') return 'Let him have them for a moment, then lie him down.';
    if (m.mode === 'flank') {
      if (m.wrong) return m.checked ? 'Now lie him down, and start over calmly.' : m.helped ? 'You blocked the side you asked for. Say “No”, then lie him down.' : 'That is the wrong way. Say “No”, then lie him down.';
      if (m.asked && !m.thanked && want && want !== m.asked) return `He did as you said, but you were asked for “${called(want)}”. Tell him “Good boy” anyway.`;
      if (m.asked && !m.thanked) return m.helped ? 'He went the right way. Tell him “Good boy”, so the word sticks.' : 'He did that on the word alone! Tell him “Good boy”.';
      if (z.dogOut < PRESSURE) return z.part === 'shoulder' ? atShoulder(w) : 'He is in tight. Say “Lie down” calmly until he does.';
      return over ? 'Well done, both of you. Lie him down.' : calls && m.asked && m.helped ? 'Right, but your body helped him. Lie him down and try from the ring.'
        : calls && m.asked && m.counted === 'other' ? 'Right for that word, but you were asked for the other one. Lie him down.' : 'Lie him down, and send him again.';
    }
    if (z.part === 'behind' || z.out < 0.6) return 'Come round to his side of the sheep, onto the ring.';
    if (calls) return blocking(z, true) ? 'Stand on the ring, straight between him and the sheep.' : l.puzzled ? `He is not sure. Say “${called(want)}” again, clearly.` : `Stand still and say “${called(want)}”.`;
    const body = blocking(z, true) ? (z.offset > 0 ? -1 : 1) : 0, next = l.alone[1] ? -1 : l.alone[-1] ? 1 : 0;
    if (l.puzzled) return body === l.puzzled ? `Good, now say “${called(l.puzzled)}” again.` : `He does not know it yet. Step ${sideOf(w, l.puzzled)} to block the other way, and say “${called(l.puzzled)}” again.`;
    return body ? 'Stand on the ring first, so your body does not give it away.' : next ? `Now the other word. Say “${called(next)}”, without moving.` : 'Say “Come by” or “Away”, without moving.';
  }
  // Which way to step, on the screen, to send him in that direction.
  function sideOf(w, dir) {
    const a = w.zone.dogAt - (dir * Math.PI) / 2, x = Math.cos(a), y = Math.sin(a);
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
  }
  // Praise is what makes the word stick.
  function learn(w) {
    const m = w.mind, l = w.lesson, q = m.asked;
    if (m.mode !== 'flank' || !q || m.wrong || !m.thanked || m.counted) return;
    m.counted = 'yes';
    l.knows[q] = Math.min(1, l.knows[q] + (m.helped ? 0.35 : 0.15));
    if (m.helped) return;
    l.alone[q]++;
    if (wanted(l) === q) l.right++; else if (wanted(l)) m.counted = 'other';
  }

  // When it gets heated: stop, settle, start again. That comes before any lesson.
  function settle(w) {
    const l = w.lesson, m = w.mind;
    if (!l.reset || (LESSONS[l.step].outrun && m.run)) return null;
    if (m.mode === 'down') return l.resets > 1 ? 'All calm again. You can also go back a lesson: the basics come first.' : 'Good. Take a breath, then start again calmly.';
    return w.whip.out || w.zone.part === 'head' || w.time - m.told < 2.5 ? lieFirst(w)
      : 'It is getting heated. Whip still. Say “Lie down” calmly until he does.';
  }
  const behindThem = (w) => (w.time - w.lesson.wrongSide < 3 && w.mind.mode === 'down' && w.zone.part === 'behind'
    ? 'Never send him from behind the sheep: it teaches bad circles. Come round first.' : null);
  const hint = (w) => (two(w) ? w.plan.text : null) || behindThem(w) || settle(w) || LESSONS[w.lesson.step].hint(w);

  const homeward = (w) => Math.hypot(w.zone.c.x - HOME.x, w.zone.c.y - HOME.y);
  const outrunHint = (w) => {
    const l = w.lesson, m = w.mind, z = w.zone, run = m.run;
    if (m.mode === 'bring') {
      return homeward(w) < 6 ? 'Well done, both of you. Lie him down.'
        : l.cornered && Math.hypot(w.handler.x - HOME.x, w.handler.y - HOME.y) > 6 ? 'Walk back to the 6 o’clock spot. He brings them after you.'
          : 'Keep walking back to where he started. He brings them in a straight line.';
    }
    if (m.mode === 'down') {
      const wait = waiting(w);
      if (wait === 'back') return 'Good. Now walk back to the 6 o’clock spot, with the sheep between you.';
      if (l.gathered) return 'Say “Walk up”. Bringing them is his reward.';
      if (wait === 'again') return 'Good, no harm done. Start that one over.';
      if (wait === 'stand') return LESSONS[l.step].outrun[l.rep].stand > 20 ? 'Walk to a ring beside him, on the side you want to block.' : 'Walk to a ring, between him and the sheep.';
      if (wait === 'other') return 'He went that way last time. Take the other side.';
      return word(w) ? `He will go round the other side of you. Say “${word(w)}”.` : 'Step to one side, into a ring. He will go round the other side of you.';
    }
    if (!run && l.gathered) return lieFirst(w);
    if (!run || run.bad) return w.whip.out ? lieFirst(w) : w.time - m.told < 4 ? 'Say it again: “Lie down”.' : 'That went wrong. Whip still, tell him to lie down, and start over.';
    if (run.turned > ROUND) return 'He is behind them, at 12 o’clock. Tell him to lie down.';
    if (run.turned > 95 * DEG) return 'He is coming round behind. Let go, and walk back to where he started.';
    if (run.cut > 0.25) return z.part === 'shoulder' ? 'He was cutting in. Your shoulder pressure is pushing him out.' : 'He is cutting in. Step to his shoulder and crack the whip: “go back”.';
    if (!m.thanked && w.time - m.sent < 3) return 'He went the right way. Tell him “Good boy” straight away.';
    return l.rep || LESSONS[l.step].outrun[0].stand > 5 ? 'Watch his line. If he cuts in, step to his shoulder and crack the whip.' : 'Good. Follow at his shoulder so he stays out wide.';
  };

  // An outrun lesson: out, round, lie down at twelve, bring them home. True if the field was reset.
  function follow(w, L, dt) {
    const l = w.lesson, m = w.mind, run = m.run;
    if (m.mode !== 'down') l.sent = true;
    if (run && !run.bad && run.turned > ROUND) { l.gathered = true; l.went = m.dir; }
    if (l.gathered) w.parked = false;
    if (!l.gathered && l.sent && m.mode === 'down') {          // stopped short: calmly back to the start
      l.calm += dt;
      if (l.calm > 2) { again(w, l.rep); return true; }
    } else l.calm = 0;
    if (l.gathered && m.mode === 'down') m.run = null;
    const way = run ? clamp(run.turned / Math.PI) * 0.5 : 0;
    const part = l.gathered ? 0.5 + 0.5 * clamp(1 - (homeward(w) - 5) / 19) : way;
    l.progress = (l.rep + part) / L.outrun.length;
    if (!l.gathered || m.mode !== 'down' || homeward(w) >= 6) return false;
    l.lastDir = l.went;
    if (l.rep + 1 < L.outrun.length) again(w, l.rep + 1);
    else { goTo(w, l.step + 1); w.lesson.lastDir = l.went; }
    return true;
  }
  // Everyone back to their places, for the same outrun or the next one.
  function again(w, rep) {
    const { step, lastDir } = w.lesson, time = w.time;
    Object.assign(w, create(step, rep));
    w.lesson.lastDir = lastDir; w.time = time; w.reset = time;
    w.advice.at = time - 9;
  }

  function teach(w, before, dt) {
    const l = w.lesson, z = w.zone, m = w.mind, L = LESSONS[l.step];
    if (L.two) return LevelTwo.teach(w, before, dt);
    const good = m.mode === 'flank' && z.part === 'shoulder' && z.dogOut > PRESSURE;
    if (L.excited && !l.lapped && good) {
      l.ways[m.dir] = Math.min(1, l.ways[m.dir] + Math.max(0, wrap(z.dogAt - before.dogAt) * m.dir) / (Math.PI * 2));
      l.lapped = l.ways[1] >= 1 && l.ways[-1] >= 1;
    }
    if (L.restless) l.eased = m.mode === 'down' ? 0 : l.eased + (good ? dt : 0);
    if (L.voice) learn(w);
    if (L.outrun && follow(w, L, dt)) return;
    if (L.laps && good && !(L.other && m.dir === l.lastDir)) {
      l.progress += Math.max(0, wrap(z.dogAt - before.dogAt) * m.dir) / (L.laps * Math.PI * 2);
    }
    // Too long in tight, and it is time to stop and reset instead of battling on.
    const hot = m.mode === 'flank' && z.dogOut < 4.5;
    l.heat = hot ? l.heat + dt : Math.max(0, l.heat - 0.3 * dt);
    if (l.heat > 7 && !l.reset) { l.reset = true; l.resets++; l.calm = 0; }
    if (l.reset) {
      if (m.mode === 'down') l.calm += dt;
      if (good || m.mode === 'bring' || l.calm > 3) { l.reset = false; l.heat = 0; }
    }
    // Out of room at the fence; stays so until the handler is well back in the pen.
    const { gap } = fence(w, w.handler.x, w.handler.y);
    l.cornered = gap < 3 || (l.cornered && gap < 9);
    if (L.progress) l.progress = clamp(L.progress(w));
    if (m.mode === 'bring') l.moved += Math.hypot(z.c.x - before.c.x, z.c.y - before.c.y);
    if (L.brings && l.moved >= L.brings && m.mode === 'down') l.brought = true;
    if (l.push && m.mode === 'flank') l.push = false;       // he gave way
    if (L.eight && m.mode === 'bring' && !l.push) {
      const g = eight(w, l.gate + 1);
      if (Math.hypot(w.handler.x - g.x, w.handler.y - g.y) < 1.4 && z.out < 4.5 && Math.abs(z.offset) > 60 * DEG) {
        l.gate++;
        l.push = l.gate % 8 === 6;                          // round the end of each loop, on the way back in
        m.press = 0;
      }
    }
    if (L.laps ? l.progress >= 1 : L.done && L.done(w)) {
      if (L.title === 'Lie him down') l.lastDir = m.dir;
      if (L.leash || L.field || L.voice) return goTo(w, l.step + 1);   // he has left the pen: start afresh
      l.step++; l.progress = 0; l.moved = 0; l.gate = 0; l.cracked = false; l.brought = false; l.push = false; l.eight = null;
      l.heat = 0; l.reset = false; l.resets = 0;
      l.wonAt = w.time;
    }
  }

  // Set the pen up afresh for a lesson, so the player can repeat one, skip one or go back.
  function goTo(w, step) {
    Object.assign(w, create(clamp(step, 0, LESSONS.length - 1)));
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
    if (say) speak(w, say);
    moveHandler(w, input, dt);
    w.dog.planted = w.mind.mode === 'down';
    Sim.step(w, think(w, dt), dt);
    w.zone = read(w);
    teach(w, before, dt);
    advise(w);
  }

  // The hint on show. It stays long enough to read, and ignores a moment's change of mind,
  // but answers at once when you have just said something.
  function advise(w) {
    const a = w.advice, now = hint(w), m = w.mind, urgent = m.itch > 1 || (LESSONS[w.lesson.step].voice && m.mode === 'flank' && m.asked && !m.thanked);
    if (now !== a.next) { a.next = now; a.since = w.time; }
    const spoke = w.said && w.said.at >= a.at && w.time - w.said.at < 0.5;
    const read = w.time - a.since > 0.3 && (w.time - a.at > 1.8 || (two(w) && w.plan.say));
    if (a.step !== w.lesson.step || (a.next !== a.text && (read || urgent || spoke))) {
      a.step = w.lesson.step; a.text = a.next; a.at = w.time;
    }
  }

  globalThis.Training = { create, step, word, prompt, canAsk, hint, LESSONS, MARKS, GATES, eight, LEAN, EXIT, FIELD, HOME, FAR, width, read, goTo, fetch, headFor, inside, toDog, PRESSURE, WORK, SHOULDER, WHIP_REACH, REACH, DEG };
})();
