// Checks for Level 2. Run with: node level2.test.js [book | play | mess]
// With no word it runs all three; they do not depend on each other, so they can run side by side.
require('./sim.js');
require('./training.js');
require('./level2.js');
const T = Training, DT = 1 / 60, STAY = { x: 0, y: 0 }, D = Math.hypot;
const only = process.argv[2];
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const many = (fn, n) => Array.from({ length: n }, (_, i) => fn(i));
let failed = 0;
function check(name, value, ok, expected) {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${value} (expected ${expected})`);
}
const at = (title) => { const i = T.LESSONS.findIndex((L) => L.title === title); if (i < 0) throw new Error(title); return i; };
const LEVEL = T.LESSONS.map((L, i) => i).filter((i) => T.LESSONS[i].two && !T.LESSONS[i].free);

// The words there is a button for right now: five that never change, and the main one.
const button = (w, word) => ['Come here', 'Good boy', 'Go back', 'Come by', 'Away'].includes(word) || T.word(w) === word;
// Someone who does what the hint said a moment ago, and aims roughly. They can only press what is there.
function player(late, rough) {
  const seen = []; let spoke = -9;
  return (w, t) => {
    seen.push([t, w.plan]);
    while (seen.length > 1 && seen[1][0] <= t - late) seen.shift();
    const p = seen[0][1]; let i = STAY, say = false;
    if (p.say && t - spoke > 1.2 && w.plan.say === p.say && button(w, p.say)) { say = p.say; spoke = t; }
    if (p.go) {
      const dx = p.go.x - w.handler.x, dy = p.go.y - w.handler.y, far = D(dx, dy), a = Math.atan2(dy, dx) + Math.sin(t * 1.3) * rough * 0.5;
      if (far > 0.5 + rough) i = { x: Math.cos(a) * Math.min(1, far), y: Math.sin(a) * Math.min(1, far) };
    }
    return { i, say };
  };
}
function until(w, stop, { late = 0.3, rough = 0.05, max = 120, change } = {}) {
  const go = player(late, rough); let t = 0;
  for (; t < max && !stop(w, t); t += DT) { let p = go(w, t); if (change) p = change(p, w, t) || p; T.step(w, p.i, p.say, DT); }
  return t < max;
}
const run = (w, secs, each) => { for (let t = 0; t < secs; t += DT) { T.step(w, STAY, false, DT); if (each) each(w, t); } return w; };
const say = (w, word) => { T.step(w, STAY, word, DT); return w.said.ok; };

if (!only || only === 'book') {
  // The order of the book, and nothing a player cannot read
  check('Level 2 follows Level 1', T.LESSONS[LEVEL[0] - 1].title, T.LESSONS[LEVEL[0] - 1].title === 'Words alone', 'Words alone');
  const order = ['A longer outrun', 'Step by step to your feet', 'The first drive', 'Let him go ahead', 'All the way round', 'Back to the fence', 'Change of direction', 'A longer drive', 'Cross drive', 'From tree to tree', 'Square flanks'];
  check('in the order of the book', LEVEL.length, order.every((title, i) => T.LESSONS[LEVEL[i]].title === title), '11 lessons');

  // Popups are for a glance: one line, a few short points that start with the key words
  const plain = (text) => text.replace(/\*\*/g, '').length;
  const wordy = T.LESSONS.filter((L) => plain(L.why) > 85 || L.points.length < 2 || L.points.length > 4
    || [...L.points, ...(L.avoid ? [L.avoid] : [])].some((p) => plain(p) > 95 || !/^\*\*[^*]+\*\*[^*]*$/.test(p)));
  check('every popup can be read at a glance', wordy.map((L) => L.title).join() || 'yes', !wordy.length, 'yes');

  // The outrun
  const far = at('A longer outrun'), cutting = (w) => w.mind.cutting > 0.7;
  const wide = many(() => {
    const w = T.create(far); let close = 99;
    const fine = until(w, () => w.lesson.part === 'twelve', { change: () => { if (w.lesson.part === 'run' && w.mind.travel < 2) close = Math.min(close, w.zone.dogOut); } });
    return fine && close;
  }, 15);
  check('“Go back” at his shoulder keeps him wide', `${Math.min(...wide).toFixed(1)} m at the closest`, wide.every((r) => r > 9.6), 'over 9.6 m');
  const quiet = many(() => {
    const w = T.create(far); let told = '';
    until(w, () => w.lesson.part !== 'run' && w.lesson.sent2, { max: 30, change: (p) => { if (w.lesson.part === 'run') { if (/too tight/.test(w.plan.text)) told = w.plan.say; if (w.mind.cutting) return { i: STAY, say: false }; } } });
    return told;
  }, 10);
  check('left alone he comes in tight, and you are told to stop him', quiet.filter((x) => x === 'Lie down').length, quiet.every((x) => x === 'Lie down'), '10 of 10');
  {
    const w = T.create(far); until(w, () => cutting(w)); w.handler.x = 0; w.handler.y = 30; w.mind.press = 0; w.zone = T.read(w);
    check('the first times the words need your body with them', say(w, 'Go back'), !w.said.ok, 'false');
  }
  const stands = [...T.LESSONS[far].runs, ...T.LESSONS[far + 1].runs].map((r) => r.stand);
  check('you move from the sheep to beside him, both ways from each place', stands.join(' '), stands.every((s, i) => !i || s >= stands[i - 1]) && stands.at(-1) > 45 && [...T.LESSONS[far].runs, ...T.LESSONS[far + 1].runs].every((r, i) => !!r.other === i % 2 > 0), 'growing');

  // The drive
  const first = at('The first drive'), sheepAway = many(() => {
    const w = T.create(first); until(w, () => w.lesson.part === 'walk');
    const c = { ...w.zone.c }, beside = [], a = LevelTwo.ahead(w);
    until(w, () => w.lesson.part !== 'walk', { change: () => { beside.push(D(w.dog.x - w.handler.x, w.dog.y - w.handler.y)); } });
    return { away: (w.zone.c.x - c.x) * a.ux + (w.zone.c.y - c.y) * a.uy, beside: mean(beside) };
  }, 15);
  check('driving takes the sheep away from you', `${mean(sheepAway.map((s) => s.away)).toFixed(1)} m`, sheepAway.every((s) => s.away > 4), 'over 4 m');
  check('  with you at his side', `${mean(sheepAway.map((s) => s.beside)).toFixed(1)} m from him`, sheepAway.every((s) => s.beside < 3.6), 'under 3.6 m');
  {
    const steps = [], w = T.create(first);
    until(w, () => w.lesson.rep === 1, { change: (p) => { if (steps.at(-1) !== w.lesson.part) steps.push(w.lesson.part); } });
    check('  step by step as he does it', steps.join(' '), steps.join(' ').startsWith('warm call walk block open release twelve reward'), 'warm call walk block open release twelve reward');
  }
  {
    const w = T.create(at('Let him go ahead')); until(w, () => w.lesson.part === 'walk' && LevelTwo.ahead(w).far > 3);
    say(w, 'Come here');
    const speed = run(w, 0.8).dog.speed, to = Math.atan2(w.handler.y - w.dog.y, w.handler.x - w.dog.x), off = Math.abs(Sim.wrap(to - w.dog.heading));
    check('  called from behind, he turns to look at you', `${(off / T.DEG).toFixed(0)} deg off, ${speed.toFixed(1)} m/s`, off < 0.4 && speed < 0.5 && /^Not from behind/.test(w.plan.text), 'looking back, and a warning');
  }

  // Inside flanks
  const passes = (stand) => {
    const w = T.create(at('Back to the fence')), l = w.lesson; until(w, () => l.rep === stand && l.part === 'round');
    let near = null; until(w, () => l.part !== 'round', { change: () => { if (Math.abs(w.zone.offset) < 0.12) near = w.zone.dogOut - w.zone.out; } });
    return near;
  };
  const near = many(() => passes(0), 8), fence = many(() => passes(2), 8);
  check('close to the sheep, he passes behind your back', near.filter((x) => x > 0).length, near.every((x) => x > 0), '8 of 8');
  check('with your back to the fence, he passes in front of you', fence.filter((x) => x < 0).length, fence.every((x) => x !== null && x < 0), '8 of 8');
  {
    const w = T.create(at('All the way round')); until(w, () => w.mind.doubt > 1 && w.lesson.part === 'round', { change: (p) => (w.mind.doubt ? { i: STAY, say: false } : null) });
    const angle = w.mind.travel / T.DEG; run(w, 2);
    check('past 9 o’clock he is unsure and stops', `${angle.toFixed(0)} deg past 12, ${w.dog.speed.toFixed(1)} m/s`, angle > 70 && angle < 110 && w.dog.speed < 0.3, 'about 90, standing');
    say(w, w.mind.dir > 0 ? 'Come by' : 'Away'); run(w, 1);
    check('  the same word again sends him on', w.mind.travel / T.DEG - angle > 10, w.mind.travel / T.DEG - angle > 10, 'true');
  }
  {
    const w = T.create(at('Change of direction')); say(w, 'Come by'); run(w, 1);
    const took = say(w, 'Away'), dir = w.mind.dir; say(w, 'Lie down'); run(w, 0.5); say(w, 'Away');
    check('a new direction only after lying down', `${took}, then ${w.mind.dir}`, !took && dir === 1 && w.mind.dir === -1, 'false, then -1');
  }

  // Cross drive and square flanks
  const cross = many(() => {
    const w = T.create(at('Cross drive')); let most = 0, x = [];
    const fine = until(w, () => w.lesson.goal >= 2 || w.lesson.step !== at('Cross drive'), { max: 200, change: () => { most = Math.max(most, D(w.handler.x, w.handler.y - 17)); x.push(w.zone.c.x); } });
    return fine && most < 4 && Math.min(...x) < -8 && Math.max(...x) > 8;
  }, 10);
  check('cross drive: over and back while you stay at 6 o’clock', cross.filter(Boolean).length, cross.every(Boolean), '10 of 10');
  const moved = (open) => many(() => {
    const w = T.create(at('Square flanks')); until(w, () => w.lesson.part === 'open');
    const c = { ...w.zone.c }; w.handler.x = 0; w.handler.y = -14;                 // out of the picture
    if (open) { w.mind.opened = true; w.mind.want = LevelTwo.WORK; }
    for (let t = 0; t < 1.7; t += DT) { w.lesson.part = 'open'; T.step(w, STAY, false, DT); }
    return D(w.zone.c.x - c.x, w.zone.c.y - c.y);
  }, 30);
  const square = mean(moved(true)), tight = mean(moved(false));
  check('a tight flank moves the sheep, a square one hardly', `${tight.toFixed(1)} m against ${square.toFixed(1)} m`, tight > 2 * square && square < 1.2, 'over twice as far');
}

if (!only || only === 'play') {
  const session = (late, rough) => {
    const w = T.create(LEVEL[0]), go = player(late, rough); let t = 0, blank = 0, mute = 0, long = '', text = '', since = 0, last = 0, back = 0, step = LEVEL[0], short = 0;
    for (; t < 2500 && T.LESSONS[w.lesson.step].two; t += DT) {
      const p = go(w, t); T.step(w, p.i, p.say, DT);
      if (!T.hint(w) || /undefined|NaN/.test(T.hint(w))) blank++;
      if (w.plan.say && T.LESSONS[w.lesson.step].two && !button(w, w.plan.say)) mute++;
      if (T.hint(w).length > long.length) long = T.hint(w);
      if (w.lesson.step === step && w.lesson.progress < last - 0.35) back++;
      step = w.lesson.step; last = w.lesson.progress;
    }
    return { t, blank, mute, long, back };
  };
  for (const [name, late, rough, n] of [['quick', 0.3, 0.05, 12], ['average', 0.8, 0.3, 12], ['slow', 1.8, 0.6, 12]]) {
    const r = many(() => session(late, rough), n), ok = r.filter((x) => x.t < 2500).length, long = r.map((x) => x.long).sort((a, b) => b.length - a.length)[0];
    check(`${name} player finishes Level 2`, `${ok} of ${n}, about ${(mean(r.map((x) => x.t)) / 60).toFixed(0)} min`, ok === n, 'all');
    check('  no blank or broken hints', r.reduce((s, x) => s + x.blank, 0), r.every((x) => !x.blank), '0');
    check('  a button for every word asked for', r.reduce((s, x) => s + x.mute, 0), r.every((x) => !x.mute), '0 times without');
    check('  the longest hint', `${long.length} characters`, long.length <= 95, 'at most 95');
    check('  progress never falls far back', r.reduce((s, x) => s + x.back, 0), r.every((x) => !x.back), '0');
  }
}

if (!only || only === 'mess') {
  const R = (a, b) => a + Math.random() * (b - a), PARTS = ['warm', 'call', 'walk', 'block', 'open', 'release', 'twelve', 'reward', 'on', 'round', 'side', 'in', 'set', 'run', 'bring', 'leash'];
  LEVEL.forEach((step) => {
    const N = 25, L = T.LESSONS[step], stuck = {}, times = [];
    for (let i = 0; i < N; i++) {
      const w = T.create(step), go = player(0.6, 0.3), spot = () => ({ x: R(-14, 14), y: R(-18, 18) }), own = PARTS.filter((p) => L.parts.includes(p));
      if (i % 2) {                                       // everyone all over the place, in the middle of some step
        const c = spot(); w.sheep.forEach((s) => Object.assign(s, { x: c.x + R(-3, 3), y: c.y + R(-3, 3) }));
        Object.assign(w.dog, spot()); Object.assign(w.handler, spot()); w.zone = T.read(w);
        w.mind.mode = ['down', 'flank', 'up', 'here'][Math.floor(R(0, 4))]; w.mind.dir = R(0, 1) < 0.5 ? 1 : -1; w.mind.last = w.zone.dogAt; w.mind.opened = R(0, 1) < 0.5;
        if (own.length) w.lesson.part = own[Math.floor(R(0, own.length))];
      }
      let t = 0, mess = 0, a = 0;                          // and someone who wanders off and says anything
      for (; t < 500 && w.lesson.step === step; t += DT) {
        let p = go(w, t);
        if (t < 200 && mess <= 0 && Math.random() < DT / 12) { mess = R(1, 4); a = R(0, 7); }
        if (mess > 0) { mess -= DT; p = { i: { x: Math.cos(a), y: Math.sin(a) }, say: Math.random() < 1.2 * DT && LevelTwo.WORDS[Math.floor(R(0, 7))] }; }
        T.step(w, p.i, p.say, DT);
        if (!Number.isFinite(w.dog.x + w.handler.x + w.zone.c.x)) throw new Error('lost: ' + L.title);
      }
      if (t >= 500) { const why = `${w.lesson.part}: ${w.plan.text}`; stuck[why] = (stuck[why] || 0) + 1; } else times.push(t);
    }
    check(`from a mess: ${L.title}`, `${times.length} of ${N}, slowest ${Math.max(...times).toFixed(0)} s ${Object.keys(stuck).length ? JSON.stringify(stuck) : ''}`, times.length === N, 'all');
  });
  const free = T.LESSONS.findIndex((L) => L.two && L.free), kept = many(() => {
    const w = T.create(free);
    for (let t = 0; t < 60; t += DT) T.step(w, { x: Math.sin(t * 0.3), y: Math.cos(t * 0.2) }, Math.random() < DT && LevelTwo.WORDS[Math.floor(R(0, 7))], DT);
    return w.lesson.step === free && Number.isFinite(w.dog.x) && !!T.hint(w);
  }, 10);
  check('Free practice: big pasture, stays open', kept.filter(Boolean).length, kept.every(Boolean), '10 of 10');
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exitCode = failed ? 1 : 0;
