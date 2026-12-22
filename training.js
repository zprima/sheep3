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

  const EXIT = { x: -(PEN - 0.7), y: -1.5 }; // inside the gate, where you lead him out

  // The pen set up for a lesson. In the first one you still have to walk to the sheep.
  function create(step = 0) {
    const w = createWorld();
    const spots = [[-1, -0.5], [0.9, -0.8], [0.1, 0.7]];
    w.sheep.forEach((s, i) => { s.x = spots[i][0]; s.y = spots[i][1]; });
    Object.assign(w.handler, { x: 0, y: LESSONS[step].restless ? 10.1 : 3.4, heading: Math.PI / 2 });
    Object.assign(w.dog, { x: 0, y: 12.4, heading: -Math.PI / 2, still: 9, crouch: 1 });
    w.mind = {
      mode: 'down',                   // down | flank | bring | leash
      dir: 1, radius: WORK, grace: 0, head: 0, behind: 0, startled: 0, loose: 0,
      itch: 0,                        // lying down, but thinking about getting up
      sent: -9, thanked: false, happy: 0,
    };
    w.lesson = {
      step, progress: 0, lastDir: step ? 1 : 0, moved: 0, gate: 0, cracked: false, cornered: false,
      brought: false, push: false,    // sheep delivered; time to step in on the dog
      heat: 0, reset: false, resets: 0, calm: 0,
    };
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
    if (m.mode === 'leash') return 'Good boy';
    if (m.mode === 'flank') {
      const justSent = !m.thanked && w.time - m.sent < 3 && z.part !== 'head';
      return justSent || (z.part === 'shoulder' && z.dogOut > PRESSURE) ? 'Good boy' : 'Lie down';
    }
    if (m.mode === 'bring' || LESSONS[w.lesson.step].restless) return 'Lie down';
    if (w.lesson.brought && LESSONS[w.lesson.step].leash && toDog(w) < 2.2) return 'Leash on';
    if (z.part === 'behind') return 'Walk up';
    if (z.out < 0.6 || Math.abs(z.offset) < 9 * DEG) return null;      // not blocking a side
    return z.offset > 0 ? 'Away' : 'Come by';
  }

  const toDog = (w) => Math.hypot(w.handler.x - w.dog.x, w.handler.y - w.dog.y);

  function speak(w) {
    const m = w.mind, z = w.zone, said = word(w);
    let ok = true;
    if (!said) ok = false;
    else if (said === 'Good boy') { m.thanked = true; m.happy = 6; }      // he relaxes and holds his distance longer
    else if (said === 'Leash on') m.mode = 'leash';
    else if (said === 'Walk up') { m.mode = 'bring'; w.lesson.moved = 0; }
    else if (said === 'Lie down' && w.whip.out) ok = false;   // whip out says go, not stop
    else if (said === 'Lie down') {
      // He hears it at his head, or in the moment after the whip has his attention.
      if (m.mode !== 'flank' || z.part === 'head' || m.startled > 0) { m.mode = 'down'; m.itch = 0; }
      else ok = false;                                      // too wound up to listen
    } else {
      m.mode = 'flank';
      m.dir = said === 'Come by' ? 1 : -1;
      m.radius = Math.max(z.dogOut, WORK - 1);
      m.grace = 1.6;                                        // time to walk to the shoulder
      m.head = m.behind = 0;
      m.sent = w.time; m.thanked = false;
    }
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
    m.thanked = false; m.startled = 2.2; m.loose = 0;             // a pause to get back to his shoulder
    m.radius = z.part === 'shoulder' ? WORK : Math.min(WORK, Math.max(m.radius, z.dogOut) + 3);
    m.grace = Math.max(m.grace, 2.4);
    if (z.part === 'shoulder' && z.dogOut < PRESSURE + 0.8) w.lesson.cracked = true;
  }

  // The dog's own decisions, given back as a direction and a speed.
  function think(w, dt) {
    const m = w.mind, d = w.dog, h = w.handler, z = w.zone;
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
      if (!m.grace) m.radius = Math.max(2.4, m.radius - clamp(m.loose / 3, 0.3) * (m.happy ? 1.4 : 2.8) * dt);
    } else if (z.part === 'none') {
      m.radius = Math.max(4, m.radius - 0.6 * dt);
    }
    // Nobody in the way: a settled dog brings the sheep, a hot one just keeps coming.
    if (m.behind > 0.5 && m.radius > 5) m.mode = 'bring';
    else if (z.part === 'behind') m.radius = Math.max(2.4, m.radius - 0.8 * dt);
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

  const atShoulder = (w) => (w.mind.mode === 'down' ? sendAgain(w)
    : !w.mind.thanked && w.time - w.mind.sent < 3 && w.zone.dogOut > PRESSURE ? 'He went the right way. Tell him “Good boy” straight away.' : {
      shoulder: w.zone.dogOut < PRESSURE ? 'Good, stay there. Your shoulder pressure is pushing him back out.'
        : 'Good. Keep walking round with him, between him and the sheep.',
      head: 'Too far ahead: that stops or turns him. Let him catch up.',
      back: w.zone.dogOut < 5 ? 'He is in tight. Crack the whip to check him, then get to his shoulder.'
        : 'You are behind him, so he is cutting in. Hurry up to his shoulder.',
      behind: 'The sheep are between you. Get back on the dog’s side.',
      none: 'Step out of the sheep, towards the dog.',
    }[w.zone.part]);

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
    spot: 'Where to stand: between him and the sheep.',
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
    dots: 'Your path. The ringed dot is the next one.',
    push: 'Step towards him here to push him out, then let go and walk on.',
    exit: 'The way out, once he is on the leash.',
  };

  const LESSONS = [
    {
      title: 'Walk to the sheep', restless: true,
      why: 'You are the handler, and your dog is lying at the fence. Walk backwards to the sheep with your eyes on him. Stay between them, so he cannot run straight in.',
      marks: ['spot', 'line', 'inner', 'outer'],
      hint: (w) => (w.mind.mode !== 'down' ? `He broke his stay. ${lieFirst(w)}`
        : w.mind.itch > 1 ? 'He is getting up! Tell him to lie down again.'
          : Math.abs(w.zone.offset) > 35 * DEG && w.zone.out < 5 ? 'Stay between him and the sheep.'
            : 'Walk straight back to the sheep. If he starts to get up, tell him to lie down.'),
      progress: (w) => 1 - (w.zone.out - 3.6) / 6.5,
      done: (w) => w.mind.mode === 'down' && w.mind.itch <= 1 && w.zone.out < 3.6 && Math.abs(w.zone.offset) < 35 * DEG,
    },
    {
      title: 'Send him',
      why: 'Your body tells him which way to go, and he learns the word along with it. Block the side you do not want. When he goes right, praise him that very moment: it is how he knows.',
      marks: ['block', 'arrow', 'clock'],
      hint: (w) => (w.mind.mode === 'down' ? (word(w) === 'Walk up' ? sendAgain(w)
        : word(w) ? `You are blocking one side, so he will take the other. Say “${word(w)}”.`
          : 'Step left or right to block the way you do not want him to go.')
        : word(w) === 'Good boy' ? 'That is it! Praise him now: say “Good boy”.'
          : w.zone.dogOut < 5 ? atShoulder(w) : 'Get to his shoulder, then praise him.'),
      done: (w) => w.mind.mode === 'flank' && w.mind.thanked,
    },
    {
      title: 'Stay at his shoulder', circling: true,
      why: 'Where you press on him decides what he does. Keep walking round with him, level with his shoulder. Falling behind is the most common mistake.',
      marks: ['shoulder', 'head', 'back'],
      hint: atShoulder,
      laps: 2,
    },
    {
      title: 'Whip and “go back”', circling: true, leans: true,
      why: 'The whip is a longer arm, never a punishment. If he comes in tight while you are at his shoulder, the crack asks him to go back out. When he gives the sheep room, praise him.',
      marks: ['inner', 'shoulder'],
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
      why: 'Two or three times round is plenty. Step ahead until you reach his head, keep the whip still, and tell him. If he turns instead, stay in front of him and say it again.',
      marks: ['head'],
      hint: lieFirst,
      done: (w) => w.mind.mode === 'down',
    },
    {
      title: 'Now the other way',
      why: 'Most dogs like one side better and get tight on the other, so work both.',
      marks: ['block', 'clock'],
      hint: (w) => {
        if (w.mind.mode !== 'down') return w.mind.dir === w.lesson.lastDir ? 'Same way as before. Step to his head to turn him.' : atShoulder(w);
        const need = w.lesson.lastDir > 0 ? 'Away' : 'Come by';
        return word(w) === need ? `That is the side to block. Say “${need}”.` : `Block the other side this time, to send him “${need}”.`;
      },
      laps: 1, other: true,
    },
    {
      title: 'Give him the sheep',
      why: 'Bringing you the sheep is what he was born to do, so it is the best reward you have. Give it when he has kept his distance. Afterwards, go back to your place between him and the sheep.',
      marks: ['balance', 'spot'],
      hint: (w) => (!w.lesson.brought ? reward(w, 4)
        : w.mind.mode !== 'down' ? lieFirst(w) : 'Now walk back to your place, between him and the sheep.'),
      progress: (w) => (w.lesson.brought ? 0.8 : 0.8 * clamp(w.lesson.moved / 4)),
      brings: 4,
      done: (w) => w.lesson.brought && w.mind.mode === 'down' && w.zone.out > 1 && Math.abs(w.zone.offset) < 60 * DEG,
    },
    {
      title: 'Figure of eight',
      why: 'This teaches him balance: wherever you go, he finds the spot across from you. Walk backwards along the dots. At each end, step towards him to push him out, then let go and walk on.',
      marks: ['dots', 'push', 'balance'],
      hint: (w) => (w.mind.mode === 'down' ? (w.zone.part === 'behind' ? 'Say “Walk up”.' : 'Walk round behind the sheep, so they are between you.')
        : w.lesson.push ? 'End of the loop. Step round the sheep towards him, to push him out.'
          : w.mind.mode === 'flank' ? 'Now let go: get back behind the sheep, and he will bring them.'
            : w.zone.out > 4 ? 'Wait for the sheep, let him bring them up to you.'
              : 'Back along the dots. He swings side to side to keep the sheep coming to you.'),
      progress: (w) => w.lesson.gate / GATES.length,
      done: (w) => w.lesson.gate >= GATES.length,
    },
    {
      title: 'End on a good note', leash: true,
      why: 'Stop while it is going well. Let him bring you the sheep once more, lie him down, then go to him with the leash. Do not call him off the sheep: he may not come.',
      marks: ['balance', 'exit'],
      hint: (w) => (w.mind.mode === 'leash' ? 'Good dog. Walk him out through the gate on the left.'
        : !w.lesson.brought ? reward(w, 3)
          : w.mind.mode !== 'down' ? lieFirst(w)
            : toDog(w) < 2.2 ? 'Put the leash on.' : 'Leave him lying there. Walk over to him.'),
      progress: (w) => (w.mind.mode === 'leash' ? 0.8 : w.lesson.brought ? 0.6 : 0.6 * clamp(w.lesson.moved / 3)),
      brings: 3,
      done: (w) => w.mind.mode === 'leash' && Math.hypot(w.handler.x - EXIT.x, w.handler.y - EXIT.y) < 1.8,
    },
    {
      title: 'Free practice',
      why: 'Mix what you have learned, both ways round, and reward him often. If it goes wrong, lie him down, think, and start again calmly. Going back a lesson is good training, not failure.',
      marks: [],
      hint: () => 'That is a full session. Keep working him, or start a new session.',
    },
  ];

  // When it gets heated: stop, settle, start again. That comes before any lesson.
  function settle(w) {
    const l = w.lesson, m = w.mind;
    if (!l.reset) return null;
    if (m.mode === 'down') return l.resets > 1 ? 'All calm again. You can also go back a lesson: the basics come first.' : 'Good. Take a breath, then start again calmly.';
    return !w.whip.out && (m.startled > 0 || w.zone.part === 'head') ? 'Now tell him to lie down.'
      : 'It is getting heated. Do not chase him: crack the whip once, then lie him down.';
  }
  const hint = (w) => settle(w) || LESSONS[w.lesson.step].hint(w);

  function teach(w, before, dt) {
    const l = w.lesson, z = w.zone, m = w.mind, L = LESSONS[l.step];
    const good = m.mode === 'flank' && z.part === 'shoulder' && z.dogOut > PRESSURE;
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
    const far = Math.hypot(w.handler.x, w.handler.y);
    l.cornered = far > PEN - 3 || (l.cornered && far > 5);
    if (L.progress) l.progress = clamp(L.progress(w));
    if (m.mode === 'bring') l.moved += Math.hypot(z.c.x - before.c.x, z.c.y - before.c.y);
    if (L.brings && l.moved >= L.brings && m.mode === 'down') l.brought = true;
    if (l.push && m.mode === 'flank') l.push = false;       // he gave way
    if (L.title === 'Figure of eight' && m.mode === 'bring' && !l.push) {
      const g = GATES[l.gate];
      if (g && Math.hypot(w.handler.x - g.x, w.handler.y - g.y) < 1.5 && z.out < 4 && z.part === 'behind') {
        l.gate++;
        l.push = l.gate === 3 || l.gate === 9;              // the far end of each loop
      }
    }
    if (L.laps ? l.progress >= 1 : L.done && L.done(w)) {
      if (L.title === 'Lie him down') l.lastDir = m.dir;
      if (L.leash) return goTo(w, l.step + 1);              // he has left the pen: start afresh
      l.step++; l.progress = 0; l.moved = 0; l.gate = 0; l.cracked = false; l.brought = false; l.push = false;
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
    if (say) speak(w);
    moveHandler(w, input, dt);
    Sim.step(w, think(w, dt), dt);
    w.zone = read(w);
    teach(w, before, dt);
    advise(w);
  }

  // The hint on show. It stays long enough to read, and ignores a moment's change of mind.
  function advise(w) {
    const a = w.advice, now = hint(w), urgent = w.mind.itch > 1;
    if (now !== a.next) { a.next = now; a.since = w.time; }
    const read = w.time - a.at > 1.8 && w.time - a.since > 0.3;
    if (a.step !== w.lesson.step || (a.next !== a.text && (read || urgent))) {
      a.step = w.lesson.step; a.text = a.next; a.at = w.time;
    }
  }

  globalThis.Training = { create, step, goTo, word, hint, LESSONS, MARKS, GATES, EXIT, PRESSURE, WORK, SHOULDER, WHIP_REACH, REACH, DEG };
})();
