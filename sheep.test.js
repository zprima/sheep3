// Behaviour checks for the sheep. Run with: node sheep.test.js
// Each check plays many random runs and compares an average with what sheep should do.
require('./sim.js');
const { step, PEN } = Sim;
// Checks 1 to 12 are about sheep and dog alone, so the handler is out of the pen for those.
const createWorld = () => Object.assign(Sim.createWorld(), { handler: null });
const DT = 1 / 60, RUNS = 60, STILL = { x: 0, y: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const centre = (w) => ({ x: mean(w.sheep.map((s) => s.x)), y: mean(w.sheep.map((s) => s.y)) });
const spread = (w) => Math.max(...w.sheep.flatMap((a) => w.sheep.map((b) => dist(a, b))));
const toward = (w, p) => ({ x: p.x - w.dog.x, y: p.y - w.dog.y });
const calm = (s) => ['graze', 'amble', 'look'].includes(s.mode);

let failed = 0;
function check(name, value, ok, expected, unit = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${value.toFixed(2)}${unit} (expected ${expected})`);
}
// Place everything exactly. Sheep are [x, y, heading].
function place(dog, sheep) {
  const w = createWorld();
  Object.assign(w.dog, { x: dog[0], y: dog[1] });
  sheep.forEach(([x, y, heading = 0], i) => Object.assign(w.sheep[i], { x, y, heading, timer: 60 }));
  return w;
}
function play(w, secs, drive, each) {
  for (let t = 0; t < secs; t += DT) {
    step(w, drive(w, t), DT);
    if (each && each(w, t) === false) return t;
  }
  return secs;
}
const many = (fn, n = RUNS) => Array.from({ length: n }, (_, i) => fn(i));
const creepTo = (target) => (w, t) => (t % 0.5 < 0.2 ? toward(w, target(w)) : STILL);

// 1. Left alone
{
  let quiet = 0, n = 0, wide = [];
  // They eye the dog for the first few seconds, as they should, so start counting after that.
  many(() => play(createWorld(), 60, () => STILL, (w, t) => { if (t < 6) return; n++; quiet += w.sheep.every(calm); wide.push(spread(w)); }));
  check('left alone, time spent calm', quiet / n * 100, quiet / n > 0.95, 'over 95', '%');
  check('left alone, flock width', mean(wide), mean(wide) < 6, 'under 6', ' m');
}
// 2. Watching the dog
{
  const off = many(() => {
    const w = place([12, 0], [[-1, -1, 2], [-1, 1, -2], [0, 0, 1.6]]);
    play(w, 3, (w, t) => (t < 0.1 ? { x: 0, y: 1 } : STILL));
    return mean(w.sheep.map((s) => Math.abs(wrap(Math.atan2(w.dog.y - s.y, w.dog.x - s.x) - s.heading - s.headYaw))));
  });
  check('dog in view, heads point at it within', mean(off) * 57.3, mean(off) < 0.45, 'under 26', ' deg');
}
// 3, 4. Flight distance, temperament, blind spot. The dog creeps up on one sheep; its two
// mates stand behind it and are made fearless, so they neither scare it nor draw it away.
function firstReaction(i, heading) {
  return mean(many(() => {
    const mates = [[-4, 1.5], [-4, -1.5]];
    const w = place([12, 0], [0, 1, 2].map((k) => (k === i ? [-1, 0, heading] : [...mates.pop(), 0])));
    w.sheep.forEach((s, k) => { if (k !== i) s.nerve = 0.3; });
    let at = 0;
    play(w, 30, creepTo((w) => w.sheep[i]), (w) => {
      if (w.sheep[i].mode === 'flee') { at = dist(w.dog, w.sheep[i]); return false; }
    });
    return at;
  }));
}
{
  const [steady, middle, flighty] = [0, 1, 2].map((i) => firstReaction(i, 0));
  check('dog in front, average sheep moves off at', middle, middle > 6 && middle < 9.5, '6 to 9.5', ' m');
  check('flighty sheep goes sooner than steady one by', flighty - steady, flighty - steady > 1, 'over 1', ' m');
  const behind = firstReaction(1, Math.PI);
  check('dog creeping up behind gets closer by', middle - behind, middle - behind > 1.5, 'over 1.5', ' m');
}
// 5. Direction
{
  const off = many((n) => {
    const a = n / RUNS * 6.283, w = place([6 * Math.cos(a), 6 * Math.sin(a)], [[-1, 0, n], [1, 0, n * 2], [0, 1, n * 3]]);
    const c = centre(w);
    play(w, 2, () => STILL);
    const e = centre(w);
    return Math.abs(wrap(Math.atan2(e.y - c.y, e.x - c.x) - a - Math.PI));
  });
  check('flees directly away from the dog, error', mean(off) * 57.3, mean(off) < 0.35, 'under 20', ' deg');
}
// 6. Fear spreads. Two sheep are too far off to mind the dog themselves.
{
  const share = many(() => {
    const w = place([9, 0], [[-3.2, -1, 0], [-3.2, 1, 0], [2.5, 0, 0]]);
    let caught = [false, false];
    play(w, 1.5, () => STILL, (w) => { [0, 1].forEach((i) => { if (w.sheep[i].mode === 'flee') caught[i] = true; }); });
    return caught.filter(Boolean).length / 2;
  });
  check('one runs, the others follow', mean(share) * 100, mean(share) > 0.8, 'over 80', '%');
}
// 7, 8. Handling, regrouping, settling
{
  const held = many(() => { const w = createWorld(), l = []; play(w, 25, creepTo(centre), (w) => { l.push(spread(w)); }); return mean(l); });
  check('gentle handling, flock width', mean(held), mean(held) < 3, 'under 3', ' m');
  const split = [], regroup = [], settle = [];
  many(() => {
    const w = createWorld(); let widest = 0;
    play(w, 5, (w) => toward(w, centre(w)), (w) => { widest = Math.max(widest, spread(w)); });
    split.push(widest);
    let together = 0, quietAt = 0;
    play(w, 60, () => STILL, (w, t) => {
      if (!together && spread(w) < 5) together = t;
      if (!quietAt && w.sheep.every(calm)) quietAt = t;
      return !(together && quietAt);
    });
    regroup.push(together || 60); settle.push(quietAt || 60);
  });
  check('charged through the middle, flock splits to', mean(split), mean(split) > 5, 'over 5', ' m');
  // Chased, but not run through: in real footage they stay within a few body lengths.
  const chased = many(() => {
    const w = createWorld(), l = [];
    const nearest = (w) => w.sheep.reduce((a, s) => (dist(s, w.dog) < dist(a, w.dog) ? s : a));
    play(w, 10, (w) => toward(w, nearest(w)), (w) => { l.push(spread(w)); });
    return mean(l);
  });
  check('chased hard, flock width', mean(chased), mean(chased) < 4, 'under 4', ' m');
  check('dog lies down, back together after', mean(regroup), mean(regroup) < 15, 'under 15', ' s');
  check('dog lies down, all calm after', mean(settle), mean(settle) < 25 && Math.max(...settle) < 60, 'under 25, never 60', ' s');
}
// 9. A split flock rejoins round the dog, not over it
{
  let closest = [], joined = 0;
  many(() => {
    const w = place([0, 0], [[-12, 0, 0], [12, 0, 3], [12, 2, 3]]); let m = 99;
    const t = play(w, 60, () => STILL, (w) => { m = Math.min(m, ...w.sheep.map((s) => dist(s, w.dog))); return spread(w) > 5; });
    closest.push(m); joined += t < 60;
  });
  check('split by a lying dog, rejoined', joined / RUNS * 100, joined / RUNS > 0.9, 'over 90', '%');
  check('  while staying clear of the dog by', mean(closest), mean(closest) > 5, 'over 5', ' m');
}
// 10. Movement quality under a running dog
{
  let flips = 0, modes = 0, stuck = 0, near = 0, secs = 0, overlap = 0, out = 0;
  many((n) => {
    const w = createWorld(), prev = w.sheep.map(() => ({ h: 0, turn: 0, mode: 'graze' }));
    play(w, 30, (w, t) => toward(w, w.sheep[Math.floor(t / 5 + n) % 3]), (w) => {
      secs += DT * 3;
      w.sheep.forEach((s, i) => {
        const p = prev[i], turn = wrap(s.heading - p.h) / DT;
        if (Math.abs(turn) > 2 && Math.abs(p.turn) > 2 && turn * p.turn < 0) flips++;
        if (s.mode !== p.mode) modes++;
        prev[i] = { h: s.heading, turn, mode: s.mode };
        if (dist(s, w.dog) < 4) { near++; if (s.speed < 0.6) stuck++; }
        if (Math.hypot(s.x, s.y) > PEN - 0.59) out++;
        for (const o of w.sheep) if (o !== s && dist(o, s) < 0.9) overlap++;
      });
    });
  });
  check('twitchy left-right turning', flips / secs, flips / secs < 0.3, 'under 0.3', ' per s');
  check('changes of mind', modes / secs, modes / secs < 1, 'under 1', ' per s');
  check('frozen with the dog close', stuck / near * 100, stuck / near < 0.05, 'under 5', '%');
  check('through the fence or each other', out + overlap, out + overlap === 0, '0', ' frames');
}
// 11. Can you herd them? A simple handler gets behind the flock and moves it across the pen.
{
  const times = many((n) => {
    const w = createWorld(), a = n / RUNS * 6.283, goal = { x: 8 * Math.cos(a), y: 8 * Math.sin(a) };
    return play(w, 60, (w) => {
      const c = centre(w), d = dist(c, goal) || 1;
      const ux = (c.x - goal.x) / d, uy = (c.y - goal.y) / d;
      let p = { x: c.x + ux * 7, y: c.y + uy * 7 };
      const r = Math.hypot(p.x, p.y); if (r > 13) { p.x *= 13 / r; p.y *= 13 / r; }
      const v = toward(w, p), far = Math.hypot(v.x, v.y);
      if (far < 0.8) return STILL;
      const bx = w.dog.x - c.x, by = w.dog.y - c.y, b = Math.hypot(bx, by) || 1;
      if (b < 9 && bx * v.x + by * v.y < 0) { v.x += bx / b * far; v.y += by / b * far; }
      return v;
    }, (w) => dist(centre(w), goal) > 3 || spread(w) > 6);
  });
  const ok = times.filter((t) => t < 60).length / RUNS;
  check('flock moved to a chosen spot', ok * 100, ok > 0.85, 'over 85', '%');
  check('  time taken', mean(times), mean(times) < 30, 'under 30', ' s');
}
// 12. Running along the fence, overtaken by the dog on the fence side
{
  const R = { early: [], deep: [], quick: [], slow: [], back: 0, wrong: 0, touch: 0, n: 0, home: [] };
  many((n) => {
    const dir = n % 2 ? 1 : -1, gap = [0.6, 1.2, 1.8][n % 3], lone = n % 4 > 1;
    const at = (r, a) => [r * Math.cos(a * dir), r * Math.sin(a * dir), (a + Math.PI / 2) * dir];
    const w = place(at(13.5, -0.7), [at(PEN - gap, 0), lone ? [-2, 9 * dir] : at(PEN - gap, -0.13), lone ? [-4, 9 * dir] : at(PEN - gap, -0.26)]);
    const run = lone ? [w.sheep[0]] : w.sheep;
    run.forEach((s) => Object.assign(s, { mode: 'flee', speed: 4.5, fear: 0.6, settle: 1, side: dir }));
    w.dog.held = 1;
    const toMates = () => dist(w.sheep[0], w.sheep[1]), before = toMates();
    const st = run.map(() => ({ early: 0, deep: 0, from: null, done: null, low: 9 }));
    play(w, 3, (w, t) => {
      const a = Math.atan2(w.dog.y, w.dog.x) + 0.25 * dir;
      return toward(w, { x: 13.6 * Math.cos(a), y: 13.6 * Math.sin(a) });
    }, (w, t) => run.forEach((s, i) => {
      const q = st[i], a = Math.atan2(s.y, s.x), g = PEN - Math.hypot(s.x, s.y);
      const nose = wrap(s.heading - a - dir * Math.PI / 2) * dir * 57.3;   // + is into the pen
      const lead = wrap(Math.atan2(w.dog.y, w.dog.x) - a) * dir * (PEN - g);
      if (lead < -3.5) q.early = g - gap;
      if (nose < -20 && nose > -150 && g < 3 && q.done === null) R.wrong++;
      if (dist(s, w.dog) < 1.04) R.touch++;
      if (q.done === null) {
        if (nose < 40) q.from = t;
        q.deep = g; q.low = Math.min(q.low, s.speed);
        if (nose > 120) q.done = t;
      }
    }));
    // On its own with its mates across the pen, a sheep may cut over to them instead.
    if (lone) { R.home.push(before - toMates()); return; }
    st.forEach((q) => {
      R.n++; R.early.push(q.early);
      if (q.done !== null) { R.back++; R.deep.push(q.deep); R.quick.push(q.done - q.from); R.slow.push(q.low); }
    });
  });
  check('overtaken alone, gets closer to its mates by', mean(R.home), mean(R.home) > 3 && Math.min(...R.home) > 0, 'over 3, never less than 0', ' m');
  check('overtaken on the fence, flock turned back', R.back / R.n * 100, R.back / R.n > 0.9, 'over 90', '%');
  check('  drift off the fence before the dog is near', mean(R.early), mean(R.early) < 0.6, 'under 0.6', ' m');
  check('  time to swing from 40 to 120 deg', mean(R.quick), mean(R.quick) < 0.3, 'under 0.3', ' s');
  check('  distance from fence when turned', mean(R.deep), mean(R.deep) < 3.5, 'under 3.5', ' m');
  check('  checks its speed, down to', mean(R.slow), mean(R.slow) < 3, 'under 3', ' m/s');
  check('  nose swung into the fence', R.wrong / R.n, R.wrong / R.n < 0.5, 'under 0.5', ' frames');
  check('  shoved along by the dog', R.touch / R.n, R.touch / R.n < 1, 'under 1', ' frames');
}
// 13. With the handler standing in the pen
{
  const away = (w) => mean(w.sheep.map((s) => dist(s, w.handler)));
  const railed = (w) => w.sheep.filter((s) => Math.hypot(s.x, s.y) > PEN - 2.5).length / 3;
  const circle = (r) => (w) => {
    const a = Math.atan2(w.dog.y, w.dog.x) + 0.35;
    return toward(w, { x: r * Math.cos(a), y: r * Math.sin(a) });
  };
  const watch = (make, secs, drive, skip) => {
    const d = [], rail = [], wide = [], pace = [];
    many(() => play(make(), secs, drive, (w, t) => {
      if (t < skip) return;
      if (w.handler) d.push(away(w)); rail.push(railed(w)); wide.push(spread(w)); pace.push(mean(w.sheep.map((s) => s.speed)));
    }));
    return { d: d.length ? mean(d) : 0, rail: mean(rail) * 100, wide: mean(wide), pace: mean(pace) };
  };
  const c = watch(Sim.createWorld, 25, circle(11.5), 6);
  check('dog circles, sheep stay by the handler', c.d, c.d < 4, 'under 4', ' m');
  check('  bunched', c.wide, c.wide < 3.5, 'under 3.5', ' m');
  check('  shuffling, not running', c.pace, c.pace < 2, 'under 2', ' m/s');
  const nearest = (w) => toward(w, w.sheep.reduce((a, s) => (dist(s, w.dog) < dist(a, w.dog) ? s : a)));
  const chasing = watch(Sim.createWorld, 15, nearest, 2), alone = watch(createWorld, 15, nearest, 2);
  check('chased, time on the fence with a handler', chasing.rail, chasing.rail < alone.rail * 0.6, `well under ${alone.rail.toFixed(0)} without`, '%');
  const back = many(() => {
    const w = Sim.createWorld(), a = Math.random() * 6.28;
    w.sheep.forEach((s, i) => Object.assign(s, { x: 11.5 * Math.cos(a + i * 0.12), y: 11.5 * Math.sin(a + i * 0.12) }));
    Object.assign(w.dog, { x: 13 * Math.cos(a - 0.6), y: 13 * Math.sin(a - 0.6) });
    return play(w, 30, (w) => {                       // get behind them and walk up
      const f = centre(w), r = Math.hypot(f.x, f.y) || 1;
      return r > 5 ? toward(w, { x: f.x / r * 13.4, y: f.y / r * 13.4 }) : STILL;
    }, (w) => away(w) > 4);
  });
  const ok = back.filter((t) => t < 30).length / RUNS * 100;
  check('dog fetches them off the fence to the handler', ok, ok > 90, 'over 90', '%');
  check('  time taken', mean(back), mean(back) < 12, 'under 12', ' s');
  const rest = many((n) => {
    const w = Sim.createWorld();
    play(w, 6, (w) => toward(w, w.sheep[n % 3]));
    return play(w, 60, () => STILL, (w) => !w.sheep.every(calm));
  }, 150);
  check('chased, then dog lies down, slowest flock to settle', Math.max(...rest), Math.max(...rest) < 45, 'under 45', ' s');
  let trod = 0;
  many(() => play(Sim.createWorld(), 20, nearest, (w) => {
    if (w.sheep.some((s) => dist(s, w.handler) < 0.85) || dist(w.dog, w.handler) < 0.7) trod++;
  }));
  check('anyone walked through the handler', trod, trod === 0, '0', ' frames');
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exitCode = failed ? 1 : 0;
