// Checks for the handler lessons. Run with: node training.test.js
// They cover what the lesson teaches: where you stand decides what the dog does.
require('./sim.js');
require('./training.js');
const T = Training, DT = 1 / 60, STAY = { x: 0, y: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
let failed = 0;
function check(name, value, ok, expected) {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${value} (expected ${expected})`);
}
const many = (fn, n = 40) => Array.from({ length: n }, (_, i) => fn(i));

// Hold the handler at an angle round the sheep from the dog (degrees, + is ahead of him).
function hold(w, degrees, r = 2.5) {
  const z = w.zone, a = z.dogAt + w.mind.dir * degrees * T.DEG;
  w.handler.x = z.c.x + Math.cos(a) * r; w.handler.y = z.c.y + Math.sin(a) * r;
}
function circling(dir = 1) {
  const w = T.create(1);
  hold(w, -dir * 25); w.mind.dir = 1;
  T.step(w, STAY, false, DT); T.step(w, STAY, true, DT);
  return w;
}
function keep(w, degrees, secs, each) {
  for (let t = 0; t < secs; t += DT) { hold(w, degrees); T.step(w, STAY, false, DT); if (each && each(w, t) === false) break; }
  return w;
}

// Sending: he goes the way you leave open
{
  const clock = many(() => circling(1).mind), anti = many(() => circling(-1).mind);
  check('block his left, he goes come by (clockwise)', clock.filter((m) => m.mode === 'flank' && m.dir === 1).length, clock.every((m) => m.mode === 'flank' && m.dir === 1), '40 of 40');
  check('block his right, he goes away (counterclockwise)', anti.filter((m) => m.mode === 'flank' && m.dir === -1).length, anti.every((m) => m.mode === 'flank' && m.dir === -1), '40 of 40');
  const w = T.create(1); T.step(w, STAY, true, DT);
  check('block neither, he stays and is puzzled', w.mind.mode, w.mind.mode === 'down' && !w.said.ok, 'down');
}
// The three pressure points
{
  const out = mean(many(() => keep(circling(), 0, 15).zone.dogOut));
  check('shoulder: he works at', out.toFixed(1) + ' m', out > T.PRESSURE + 1, 'well outside 6.5');
  const recover = mean(many(() => { const w = circling(); w.mind.radius = 3; keep(w, -60, 3); return keep(w, 0, 6).zone.dogOut; }));
  check('shoulder: pushes a tight dog back out to', recover.toFixed(1) + ' m', recover > T.PRESSURE, 'over 6.5');
  const cut = mean(many(() => { let m = 99; keep(circling(), -60, 6, (w) => { m = Math.min(m, w.zone.dogOut); }); return m; }));
  check('back end: he cuts in to', cut.toFixed(1) + ' m', cut < 3.5, 'under 3.5');
  const turned = many(() => { const w = circling(); keep(w, 0, 3); const d = w.mind.dir; keep(w, 50, 2, (w) => w.mind.dir === d); return w.mind.dir !== d; });
  check('head: he turns back', turned.filter(Boolean).length, turned.every(Boolean), '40 of 40');
  const stops = many(() => { const w = circling(); keep(w, 0, 3); keep(w, 45, 0.3); T.step(w, STAY, true, DT); return w.mind.mode === 'down'; });
  check('head, then "lie down": he drops', stops.filter(Boolean).length, stops.every(Boolean), '40 of 40');
  const deaf = many(() => { const w = circling(); keep(w, 0, 3); keep(w, -60, 1); T.step(w, STAY, true, DT); return w.mind.mode !== 'down'; });
  check('"lie down" from behind him: ignored', deaf.filter(Boolean).length, deaf.every(Boolean), '40 of 40');
  // From behind him, said a number of times: works on a dog in tight, not on one running wide
  const repeat = (deg, secs, times, whip) => many(() => {
    const w = circling(); keep(w, 0, 3); keep(w, deg, secs);
    if (whip) T.step(w, { x: 0, y: 0, whip }, false, DT);
    for (let i = 0; i < times; i++) { hold(w, deg); T.step(w, STAY, true, DT); if (i < times - 1) keep(w, deg, 0.6); }
    return w.mind.mode === 'down';
  }).filter(Boolean).length;
  const tightDog = [1, 2, 3].map((n) => repeat(-60, 4, n));
  check('in tight, "lie down" once, twice, three times', tightDog.join(', '), tightDog.join() === '0,0,40', '0, 0, 40');
  check('the whip is no shortcut to "lie down"', repeat(-60, 4, 1, true), repeat(-60, 4, 1, true) === 0, '0');
}
// The whip
{
  const tight = () => { const w = circling(); w.mind.radius = 3.2; w.mind.grace = 0; keep(w, -60, 2.5); return w; };
  const crackAt = (deg) => mean(many(() => { const w = tight(); hold(w, deg); T.step(w, STAY, false, DT); T.step(w, { x: 0, y: 0, whip: true }, false, DT); return keep(w, deg, 1.2).zone.dogOut; }));
  const good = crackAt(0), late = crackAt(-60);
  check('whip from the shoulder against from behind', `${good.toFixed(1)} and ${late.toFixed(1)} m`, good > late + 0.5 && good > 5, 'further out from the shoulder');
  const off = many(() => { const w = T.create(1); T.step(w, { x: 0, y: 0, whip: true }, false, DT); return w.mind.mode === 'flank'; });
  check('moving the whip while he lies down sets him off', off.filter(Boolean).length, off.every(Boolean), '40 of 40');
  const arm = many(() => { const w = circling(); keep(w, 0, 3); hold(w, -40); T.step(w, STAY, false, DT); const a = w.zone.part; T.step(w, { x: 0, y: 0, whip: true }, false, DT); return a === 'back' && w.zone.part === 'shoulder'; });
  check('held out, it works as a longer arm', arm.filter(Boolean).length, arm.every(Boolean), '40 of 40');
}
// Walking: a half-pushed thumb stick is slower, a diagonal is no faster
{
  const pace = (x, y) => { const w = T.create(1); w.handler.x = w.handler.y = 0; for (let t = 0; t < 1; t += DT) T.step(w, { x, y }, false, DT); return w.handler.speed; };
  const full = pace(1, 0), half = pace(0.5, 0), slant = pace(1, 1);
  check('walk full, half, diagonal', [full, half, slant].map((v) => v.toFixed(1)).join(', ') + ' m/s', Math.abs(half - full / 2) < 0.05 && Math.abs(slant - full) < 0.05, 'half as fast, same');
}
// Sheep: easy while he works wide, stirred up when he cuts in
{
  const pace = (deg) => mean(many(() => { const l = []; keep(circling(), deg, 8, (w, t) => { if (t > 3) l.push(mean(w.sheep.map((s) => s.speed))); }); return mean(l); }));
  const wide = pace(0), tight = pace(-60);
  check('sheep pace, dog wide against dog tight', `${wide.toFixed(1)} and ${tight.toFixed(1)} m/s`, tight > wide * 2 && tight > 1.5, 'far more when tight');
}
// Giving him the sheep: he stays opposite and brings them
{
  const r = many(() => {
    const w = T.create(1), z = w.zone;
    w.handler.x = 0; w.handler.y = -3; T.step(w, STAY, false, DT); T.step(w, STAY, true, DT);
    const from = w.zone.c.y, off = [];
    for (let t = 0; t < 9; t += DT) {
      T.step(w, { x: 0, y: w.zone.out < 3 && w.handler.y > -10 ? -1 : 0 }, false, DT);
      if (t > 3) off.push(Math.abs(wrap(w.zone.offset - Math.PI)));
    }
    return { moved: from - w.zone.c.y, off: mean(off) / T.DEG };
  });
  const moved = mean(r.map((x) => x.moved)), off = mean(r.map((x) => x.off));
  check('walk up: he brings the sheep', moved.toFixed(1) + ' m', moved > 4, 'over 4');
  check('  staying opposite you, within', off.toFixed(0) + ' deg', off < 30, 'under 30');
}
// Whole session, played by following the hints with arrow keys
function player(w) {
  const z = w.zone, m = w.mind, h = w.handler, l = w.lesson, D = Math.hypot, L = T.LESSONS[l.step].title;
  const word = T.word(w), head = z.part === 'head';
  let tx = h.x, ty = h.y, say = false, whip = false;
  const at = (a, r) => {                                  // walk round the sheep, not through them
    const q = z.handlerAt + Math.max(-0.6, Math.min(0.6, wrap(a - z.handlerAt)));
    tx = z.c.x + Math.cos(q) * r; ty = z.c.y + Math.sin(q) * r;
  };
  const lie = () => { if (m.mode === 'flank') { at(z.dogAt + m.dir * 0.9, 2.6); say = word === 'Lie down' && (head || z.dogOut < T.PRESSURE); } else say = m.mode === 'bring'; };
  const send = (dir) => { at(z.dogAt - dir * 0.4, 2.6); say = word === (dir > 0 ? 'Come by' : 'Away'); };
  const follow = () => at(z.dogAt + m.dir * 0.05, 2.4);
  const behind = () => { at(z.dogAt + Math.PI, 3); say = word === 'Walk up'; };
  const reward = (enough) => {
    if (m.mode === 'flank') lie();
    else if (m.mode === 'down') behind();
    else if (l.moved >= enough) say = true;
    else if (l.cornered) { tx = 0; ty = 0; }
    else if (z.out <= 4) { tx = h.x + (h.x - z.c.x); ty = h.y + (h.y - z.c.y); }
  };
  if (l.reset && m.mode === 'flank') lie();
  else if (l.reset && m.mode === 'down') say = false;
  else if (L === 'Walk to the sheep') { if (m.mode === 'down') { at(z.dogAt, 2.8); say = m.itch > 1; } else lie(); }
  else if (L === 'Send him') { if (m.mode === 'down') send(1); else { follow(); say = word === 'Good boy'; } }
  else if (L === 'Stay at his shoulder') { if (m.mode === 'down') send(1); else { follow(); say = word === 'Good boy' && !m.thanked; } }
  else if (L.startsWith('Whip')) {
    if (m.mode === 'down') send(1);
    else { follow(); say = l.cracked && word === 'Good boy' && !m.thanked; whip = !l.cracked && z.part === 'shoulder' && z.dogOut < 6.4; }
  } else if (L === 'Lie him down') lie();
  else if (L === 'Now the other way') {
    if (m.mode === 'down') send(-l.lastDir);
    else if (m.mode === 'flank' && m.dir === l.lastDir) at(z.dogAt + m.dir * 0.9, 2.6);
    else { follow(); say = word === 'Good boy' && !m.thanked; }
  } else if (L === 'Give him the sheep') {
    if (!l.brought) reward(4); else if (m.mode === 'down') at(z.dogAt, 2.6); else lie();
  } else if (L === 'Figure of eight') {
    if (m.mode === 'down') behind();
    else if (l.push) { tx = w.dog.x; ty = w.dog.y; }
    else if (m.mode === 'flank') at(z.dogAt + Math.PI, 3);
    else if (z.out < 4) ({ x: tx, y: ty } = T.eight(w, l.gate + 1));
  } else if (L === 'End on a good note') {
    if (m.mode === 'leash') { tx = T.EXIT.x; ty = T.EXIT.y; }
    else if (!l.brought) reward(3);
    else if (m.mode !== 'down') lie();
    else if (word === 'Leash on') say = true;
    else if (Math.abs(z.offset) < 0.8) { tx = w.dog.x; ty = w.dog.y; } else at(z.dogAt, 3);
  }
  else if (L === 'Same work, more room') {
    if (l.lapped) reward(4);
    else if (m.mode === 'down') send(l.ways[1] < 1 ? 1 : -1);
    else if (l.ways[m.dir] >= 1) lie(); else { follow(); say = word === 'Good boy' && !m.thanked; }
  } else if (T.LESSONS[l.step].outrun) {
    const plan = T.LESSONS[l.step].outrun[l.rep], run = m.run, home = () => { tx = T.HOME.x; ty = T.HOME.y; };
    if (m.mode === 'bring') { home(); say = D(z.c.x - T.HOME.x, z.c.y - T.HOME.y) < 5.5; }
    else if (m.mode === 'down') {
      if (l.gathered) { home(); say = word === 'Walk up'; }
      else if (!l.sent) {
        const dir = plan.other ? -l.lastDir : 1, side = plan.stand > 5 ? 1.3 : 1;
        tx = z.c.x + dir * side; ty = z.c.y + Math.min(plan.stand, 25);     // to the right of him for come by
        say = word === (dir > 0 ? 'Come by' : 'Away');
      }
    } else if (!run && l.gathered) lie();
    else if (!run || run.bad) { at(z.dogAt + m.dir * 0.5, 3); say = word === 'Lie down'; }
    else if (word === 'Lie down') { say = true; home(); }
    else if (run.turned > 1.7) home();
    else if (plan.stand < 5) { follow(); say = word === 'Good boy' && !m.thanked; whip = run.cut > 0.25; }
    else { say = word === 'Good boy' && !m.thanked; whip = run.cut > 0.25; }
  }
  else if (T.LESSONS[l.step].voice) {
    const calls = T.LESSONS[l.step].voice.calls, ring = () => at(z.dogAt, 2.9), name = (q) => (q > 0 ? 'Come by' : 'Away');
    if (m.mode === 'bring') say = true;
    else if (m.mode === 'flank') { if (z.dogOut < T.PRESSURE && !m.wrong) lie(); else follow(); say = m.asked && !m.wrong && !m.thanked ? 'Good boy' : true; }
    else if (z.part === 'behind' || z.out < 0.6) ring();
    else if (l.puzzled && !calls) { at(z.dogAt - l.puzzled * 0.6, 2.9); if (z.offset * l.puzzled < -0.43) say = name(l.puzzled); }
    else {
      ring();
      const next = calls ? (/“(Come by|Away)”/.exec(T.hint(w)) || [])[1] : name(l.alone[1] ? -1 : 1);
      if (Math.abs(z.offset) < 0.22 && next) say = next;
    }
  }
  whip = m.mode === 'flank' && (whip || (z.dogOut < 5 && z.part === 'shoulder' && !say)) && w.time - w.whip.crackAt > 1.5;
  const dx = tx - h.x, dy = ty - h.y;
  return {
    i: {
      x: Math.abs(dx) > 0.2 && Math.abs(dx) > 0.4 * Math.abs(dy) ? Math.sign(dx) : 0,
      y: Math.abs(dy) > 0.2 && Math.abs(dy) > 0.4 * Math.abs(dx) ? Math.sign(dy) : 0,
      whip,
    },
    say: !whip && say,
  };
}
{
  const runs = many(() => {
    const w = T.create(); let cool = 0, t = 0;
    for (; t < 500 && !T.LESSONS[w.lesson.step].free; t += DT) {
      const p = player(w), say = cool <= 0 && p.say;
      cool = say ? 0.6 : cool - DT;
      T.step(w, p.i, say, DT);
    }
    return t;
  }, 30);
  const ok = runs.filter((t) => t < 500).length;
  check('following the hints finishes the session', `${ok} of 30`, ok === 30, '30 of 30');
  check('  time taken', mean(runs).toFixed(0) + ' s', mean(runs) < 300, 'under 300');
  const idle = many(() => { const w = T.create(1); T.step(w, { x: -1, y: 0 }, false, DT); for (let t = 0; t < 40; t += DT) T.step(w, t < 0.4 ? { x: -1, y: 0 } : STAY, t > 0.5 && w.lesson.step <= 1, DT); return w.lesson.step; });
  check('sending him and standing still gets no further than lesson', Math.max(...idle) + 1, Math.max(...idle) <= 2, '3');
}
// The outrun: a green dog cuts in unless he is held out; later he keeps his own line
{
  const send = (step, rep = 0) => {
    const w = T.create(step, rep); w.lesson.lastDir = -1; w.handler.x += 1.3;
    T.step(w, STAY, false, DT); T.step(w, STAY, true, DT);
    return w;
  };
  const alone = (step, rep) => many(() => {
    const w = send(step, rep); let near = 99;
    for (let t = 0; t < 12 && w.mind.run && !w.mind.run.bad; t += DT) { T.step(w, STAY, false, DT); near = Math.min(near, w.zone.dogOut); }
    return near;
  });
  const at = (title) => T.LESSONS.findIndex((L) => L.title === title);
  const green = mean(alone(at('The first outrun'))), half = mean(alone(at('Closer to him'))), done = mean(alone(at('From your feet')));
  check('outrun with no help, closest: first, halfway, finished', `${green.toFixed(1)}, ${half.toFixed(1)}, ${done.toFixed(1)} m`, green < T.PRESSURE && half > green && done > half && done > 9, 'wider each time, first one inside 6.5');
  const again = many(() => {                              // it goes wrong, and following the hints puts it right
    const step = at('The first outrun'), w = send(step); let t = 0, cool = 0, wrong = false;
    for (; t < 90 && w.lesson.step === step; t += DT) {
      if (!wrong) { T.step(w, STAY, false, DT); wrong = !!(w.mind.run && w.mind.run.bad); continue; }
      const p = player(w), say = cool <= 0 && p.say;
      cool = say ? 0.6 : cool - DT;
      T.step(w, p.i, say, DT);
    }
    return wrong && t < 90;
  });
  check('  a spoilt outrun is started over and finished', again.filter(Boolean).length, again.every(Boolean), '40 of 40');
  const still = T.create(at('From your feet')); still.handler.y = 17;
  for (let t = 0; t < 3; t += DT) T.step(still, { x: 0, y: 1 }, false, DT);
  check('  and you step round him', still.handler.y.toFixed(1), still.handler.y > 21, 'past him, over 21');
  check('  walking into a lying dog does not move him', Math.hypot(still.dog.x, still.dog.y - 20).toFixed(1) + ' m', Math.hypot(still.dog.x, still.dog.y - 20) < 0.3, '0');
}
// The words: he learns them by praise, and what the body says comes first
{
  const lesson = T.LESSONS.findIndex((L) => L.title === 'Say the word first');
  const ask = (dir, knows, offset = 0) => {
    const w = T.create(lesson); w.lesson.knows = { 1: knows, [-1]: knows };
    const a = w.zone.dogAt + (offset * Math.PI) / 180;
    w.handler.x = w.zone.c.x + Math.cos(a) * 3; w.handler.y = w.zone.c.y + Math.sin(a) * 3;
    T.step(w, STAY, false, DT); T.step(w, STAY, dir > 0 ? 'Come by' : 'Away', DT);
    return w;
  };
  const both = (fn) => many(() => fn(1)).concat(many(() => fn(-1))), all = (list) => list.filter(Boolean).length;
  const fresh = all(both((q) => ask(q, 0).mind.mode === 'down'));
  check('word alone, before he knows it: he stays, puzzled', fresh, fresh === 80, '80 of 80');
  const helped = all(both((q) => { const m = ask(q, 0, -q * 30).mind; return m.mode === 'flank' && m.dir === q && !m.wrong; }));
  check('word and body together: he goes right', helped, helped === 80, '80 of 80');
  const crossed = all(both((q) => { const m = ask(q, 1, q * 30).mind; return m.dir === -q && m.wrong; }));
  check('word against body: he follows the body', crossed, crossed === 80, '80 of 80');
  const told = all(both((q) => ask(q, 0).advice.text.startsWith('He does not know it yet')));
  check('puzzled: the hint says what to do at once', told, told === 80, '80 of 80');
  const other = all(many(() => {
    const w = T.create(lesson + 1); w.lesson.knows = { 1: 1, [-1]: 1 };
    T.step(w, STAY, false, DT); T.step(w, STAY, w.advice.text.includes('Away') ? 'Come by' : 'Away', DT);
    return w.advice.text.includes('but you were asked for') && w.lesson.right === 0;
  }));
  check('words alone, the other word: the hint says so', other, other === 40, '40 of 40');
  const known = all(both((q) => { const m = ask(q, 1).mind; return m.mode === 'flank' && m.dir === q; }));
  check('word alone, once he knows it: he goes right', known, known === 80, '80 of 80');
  const stopped = all(both((q) => {
    const w = ask(q, 1, q * 30); for (let t = 0; t < 1; t += DT) T.step(w, STAY, false, DT);
    const no = T.word(w) === 'No'; T.step(w, STAY, true, DT); T.step(w, STAY, false, DT); T.step(w, STAY, true, DT);
    return no && w.mind.mode === 'down';
  }));
  check('wrong way: “No”, then “Lie down” stops him', stopped, stopped === 80, '80 of 80');
}
// As the book has it: details that are easy to lose
{
  const at = (title) => T.LESSONS.findIndex((L) => L.title === title);
  const up = T.create(0); up.mind.itch = 2.99; hold(up, 0); for (let t = 0; t < 0.5; t += DT) { hold(up, 0); T.step(up, STAY, false, DT); }
  const first = T.hint(up); keep(up, 0, 3);
  check('he breaks his stay: shoulder first, then lie him down', `${first} / ${T.hint(up)}`, up.mind.mode === 'flank' && /shoulder/.test(first) && /head/.test(T.hint(up)), 'shoulder, then head');
  const more = T.create(at('Same work, more room')); hold(more, -25); T.step(more, STAY, false, DT); T.step(more, STAY, true, DT); keep(more, 0, 30);
  check('more room: one way round is not enough', `${more.lesson.ways[1].toFixed(1)} and ${more.lesson.ways[-1].toFixed(1)}, ${T.hint(more)}`, more.lesson.ways[1] === 1 && !more.lesson.lapped && /other way/.test(T.hint(more)), 'asked for the other way');
  const steps = T.LESSONS[at('Closer to him')].outrun;
  check('closer to him: both ways from each distance', steps.map((o) => o.stand + (o.other ? ' other way' : '')).join(', '), steps.length === 4 && steps.every((o, i) => !!o.other === i % 2 > 0 && (i % 2 === 0 || o.stand === steps[i - 1].stand)), 'in pairs');
  const wrong = T.create(at('Words alone')); wrong.handler.y = -3; T.step(wrong, STAY, false, DT); T.step(wrong, STAY, 'Away', DT);
  check('sent from behind the sheep: he stays, and it says why', wrong.advice.text, wrong.mind.mode === 'down' && /^Never send him from behind/.test(wrong.advice.text), 'the reason');
}
// A player who loses him: stands still until he is in tight, then does as told
{
  const back = many(() => {
    const w = T.create(); let cool = 0, t = 0, lost = 0;
    for (; t < 500 && !T.LESSONS[w.lesson.step].free; t += DT) {
      if (w.lesson.step === 2 && w.lesson.progress > 0.1 && lost < 6) { lost += DT; T.step(w, STAY, false, DT); continue; }
      const p = player(w), say = cool <= 0 && p.say;
      cool = say ? 0.6 : cool - DT;
      T.step(w, p.i, say, DT);
    }
    return t;
  }, 30);
  const ok = back.filter((t) => t < 500).length;
  check('after losing him, following the hints still finishes', `${ok} of 30`, ok === 30, '30 of 30');
  check('  time taken', mean(back).toFixed(0) + ' s', mean(back) < 300, 'under 300');
}
// People react late and aim roughly. They should get through too.
{
  const slow = (lag, beat, shake) => {
    const w = T.create(), queue = []; let t = 0, next = 0, cool = 0, input = STAY, short = 0, shownAt = 0, text = '', step = 0;
    for (; t < 900 && !T.LESSONS[w.lesson.step].free; t += DT) {
      if (t >= next) {
        next = t + beat * (0.7 + Math.random() * 0.6);
        const p = player(w), a = Math.atan2(p.i.y, p.i.x) + (Math.random() - 0.5) * 2 * shake, go = p.i.x || p.i.y ? 1 : 0;
        queue.push({ at: t + lag, x: Math.cos(a) * go, y: Math.sin(a) * go, whip: p.i.whip, say: p.say });
      }
      let say = false;
      while (queue.length && queue[0].at <= t) { input = queue.shift(); if (input.say && t > cool) { say = input.say; cool = t + 0.8; } }
      T.step(w, input, say, DT);
      if (w.advice.text !== text) {
        if (text && t - shownAt < 1.7 && w.lesson.step === step && step > 0 && !(w.time - (w.reset ?? -9) < 1) && !(w.said && w.time - w.said.at < 1)) { short++; if (process.env.TRACE) console.log('   short:', step, text, '>', w.advice.text); };
        text = w.advice.text; shownAt = t; step = w.lesson.step;
      }
    }
    return { t, short };
  };
  for (const [name, ...how] of [['average', 0.35, 0.3, 0.35], ['slow', 0.55, 0.5, 0.5]]) {
    const r = many(() => slow(...how), 40), ok = r.filter((x) => x.t < 900).length;
    check(`${name} player finishes the session`, `${ok} of 40, about ${mean(r.map((x) => x.t)).toFixed(0)} s`, ok === 40, '40 of 40');
    check('  hints gone before they can be read', r.reduce((n, x) => n + x.short, 0), r.every((x) => !x.short), '0');
  }
}
// Figure of eight: he cuts the corner until you step at him, and is opposite you through the middle
{
  const step = T.LESSONS.findIndex((L) => L.eight);
  const play = (press) => {
    const w = T.create(step), middle = [], tight = [];
    let pushed = 0, asked = 0, t = 0;
    for (; t < 90 && w.lesson.step === step; t += DT) {
      const l = w.lesson, was = l.push, p = player(w), leave = l.push && !press;
      if (leave) { const g = T.eight(w, l.gate + 1); p.i = { ...p.i, x: g.x - w.handler.x, y: g.y - w.handler.y }; if (Math.hypot(p.i.x, p.i.y) < 0.3) p.i = STAY; }
      T.step(w, p.i, p.say, DT);
      if (!was && l.push) asked++;
      if (was && !l.push) pushed++;
      if ([0, 1].includes(w.lesson.gate % 8) && w.lesson.gate > 7) middle.push(Math.abs(Math.abs(w.zone.offset) - Math.PI) / T.DEG);
      if (l.push) tight.push(Math.abs(Math.abs(w.zone.offset) - Math.PI) / T.DEG);
    }
    return { done: w.lesson.step > step, t, middle: mean(middle.length ? middle : [180]), tight: mean(tight.length ? tight : [0]), pushed, asked };
  };
  const good = many(() => play(true)), idle = many(() => play(false));
  const off = mean(good.map((g) => g.middle)), cut = mean(good.map((g) => g.tight)), time = mean(good.map((g) => g.t));
  check('figure of eight: through the middle he is opposite you, within', off.toFixed(0) + ' deg', off < 15, 'under 15');
  check('  in the loops he cuts the corner, off by', cut.toFixed(0) + ' deg', cut > 60, 'over 60');
  check('  stepping at him opens him out, both times', good.filter((g) => g.pushed === 2 && g.done).length, good.every((g) => g.pushed === 2 && g.done), '40 of 40');
  check('  without that he stays on the inside', idle.filter((g) => !g.done && g.asked === 1).length, idle.every((g) => !g.done && g.asked === 1), '40 of 40');
  check('  once round at a backwards walk takes', time.toFixed(0) + ' s', time > 20 && time < 45, '20 to 45 s');
}
// No dead ends: every lesson, from any mess, can be finished by following the hints
{
  const R = (a, b) => a + Math.random() * (b - a);
  const spot = (r) => { const a = R(0, Math.PI * 2), q = Math.sqrt(Math.random()) * r; return { x: Math.cos(a) * q, y: Math.sin(a) * q }; };
  const mess = (step) => {
    const w = T.create(1);
    for (let tries = 0; tries < 50; tries++) {
      T.goTo(w, step);
      const together = Math.random() < 0.5, c = spot(11);
      for (const s of w.sheep) Object.assign(s, together ? { x: c.x + R(-1.2, 1.2), y: c.y + R(-1.2, 1.2) } : spot(12.5));
      Object.assign(w.handler, spot(13)); Object.assign(w.dog, spot(13));
      Object.assign(w.mind, { mode: ['down', 'flank', 'bring'][Math.floor(R(0, 3))], dir: Math.random() < 0.5 ? 1 : -1, radius: R(2.4, 9.6), grace: 0, head: 0, behind: 0, asked: 0 });
      w.lesson.lastDir = Math.random() < 0.5 ? 1 : -1;
      w.lesson.sent = true;                           // before he is sent, he is always at his starting place
      T.step(w, STAY, false, DT);
      if (w.lesson.step === step) return w;
    }
    return null;                                      // this lesson is won by every start tried
  };
  T.LESSONS.filter((L) => !L.free).forEach((L, step) => {
    let slow = 0, stuck = 0, blank = 0;
    for (let i = 0; i < 100; i++) {
      const w = mess(step); let t = 0, cool = 0;
      for (; w && t < 120 && w.lesson.step === step; t += DT) {
        if (!T.hint(w)) blank++;
        const p = player(w), say = cool <= 0 && p.say;
        cool = say ? 0.6 : cool - DT;
        T.step(w, p.i, say, DT);
      }
      if (!w || t >= 120) { stuck++; if (process.env.TRACE && w) console.log('   stuck:', L.title, JSON.stringify({ mode: w.mind.mode, part: w.zone.part, out: w.zone.out, dogOut: w.zone.dogOut, h: [w.handler.x, w.handler.y], c: w.zone.c, l: w.lesson })); }
      slow = Math.max(slow, t);
    }
    check(`from a mess: ${L.title}`, `${100 - stuck} of 100, slowest ${slow.toFixed(0)} s, ${blank} blank hints`, !stuck && !blank, 'all 100, no blank hints');
    const j = T.create(1); T.goTo(j, step); T.step(j, STAY, false, DT);
    if (j.lesson.step !== step) check(`  jumping to: ${L.title}`, 'skipped past', false, 'stays there');
  });
}
// Free practice, in the pen and in the field, never ends by itself
T.LESSONS.forEach((L, step) => {
  if (!L.free) return;
  const kept = many(() => {
    const w = T.create(); T.goTo(w, step);
    for (let t = 0; t < 40; t += DT) T.step(w, { x: Math.sin(t), y: Math.cos(t * 0.7), whip: t % 9 < 0.2 }, t % 2 < DT, DT);
    return w.lesson.step === step && w.pen.long > 0 === !!L.field && !!T.hint(w);
  }, 10);
  check(L.title + ', stays open', kept.filter(Boolean).length, kept.every(Boolean), '10 of 10');
});
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exitCode = failed ? 1 : 0;
