// Simulation only: no drawing, no DOM. Units are metres, seconds and radians.
// The pen is centred on (0, 0). A field is a pen stretched north to south: round ends of
// radius r, with straight sides reaching `long` either way from the middle.
(function () {
  'use strict';

  const PEN = 14;           // pen radius
  const SHEEP_R = 0.6;      // body radius for collisions
  const DOG_R = 0.42;
  const HANDLER_R = 0.4;

  const DOG = {
    creep: 1.8,             // speed the moment a key goes down
    run: 10,               // speed once a key has been held
    rampTime: 0.8,          // seconds of holding to get from creep to run
    grip: 8,                // how fast velocity follows the keys
  };

  const SHEEP = {
    flight: 7.5,            // calm flight zone: closer than this and they move off
    flightFear: 3,          // extra flight zone when frightened
    flightClosing: 0.35,    // extra flight zone per m/s the dog is closing at
    flightKeep: 1.35,       // once moving, they carry on to this much more than that
    notice: 16,             // they lift their heads and watch inside this range
    blindAngle: 2.6,        // more than this off the nose is behind them, out of sight
    walk: 0.55,
    run: 5.6,               // slower than the dog, so it can always get round them
  };

  const HANDLER = {
    comfort: 0.4,           // how much the flight zone shrinks right beside them
    pull: 1.7,              // how strongly pressed sheep make for them
  };

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const rand = (a, b) => a + Math.random() * (b - a);
  const turnTo = (a, target, max) => a + clamp(wrap(target - a), -max, max);

  // How far inside the fence a point is, and which way is out.
  function fence(w, x, y) {
    const { r, long } = w.pen, oy = y - clamp(y, -long, long), d = Math.hypot(x, oy) || 0.001;
    return { gap: r - d, ux: x / d, uy: oy / d };
  }

  function makeSheep(x, y, nerve) {
    return {
      x, y, vx: 0, vy: 0, speed: 0, heading: rand(-Math.PI, Math.PI),
      nerve,                // temperament: above 1 is flighty, below 1 is steady
      mode: 'graze',        // graze | amble | look | alert | rejoin | flee
      timer: rand(1, 5),
      tx: 0, ty: 0,         // where an ambling sheep is heading
      fear: 0,              // slow: how rattled it still is
      direct: 0,            // fast: pressure felt from the dog itself
      pressure: 0,          // as above, plus alarm caught from the flock
      settle: 0, pivot: 0, pivotDir: 0, side: 0,   // side: which way round the fence it is running
      headYaw: 0, headDown: 1, gait: rand(0, 6), wobble: rand(0, 100),
    };
  }

  function createWorld() {
    return {
      time: 0,
      pen: { r: PEN, long: 0 },
      trust: 1,               // how much sheep make for the handler: 0 while they are driven away from them
      calm: 1,                // below 1, sheep that know the work let a dog pass a little closer
      drift: 0,               // sheep on the move edge off sideways by this much, m/s to the right of their way
      parked: false,          // settled to graze where they are, rather than staying by the handler
      dog: {
        x: 0, y: 10, vx: 0, vy: 0, speed: 0, heading: -Math.PI / 2,
        held: 0, still: 0, crouch: 0, gait: 0, headYaw: 0,
      },
      sheep: [
        makeSheep(-1.6, -5.2, 0.86),
        makeSheep(1.3, -6.4, 1.0),
        makeSheep(0.9, -3.9, 1.16),
      ],
      handler: { x: 0.5, y: 0.5, vx: 0, vy: 0, speed: 0, heading: Math.PI / 2, gait: 0 },
    };
  }

  const toHandler = (s, w) => (w.handler ? Math.hypot(w.handler.x - s.x, w.handler.y - s.y) : Infinity);

  function stepDog(w, input, dt) {
    const d = w.dog;
    const len = Math.hypot(input.x, input.y);
    if (len > 0) {
      d.held = Math.min(DOG.rampTime, d.held + dt);
      d.still = 0;
    } else {
      d.held = Math.max(0, d.held - dt * 3);
      d.still += dt;
    }
    // The training brain asks for an exact speed; otherwise holding a key builds one up.
    const top = input.speed || DOG.creep + (DOG.run - DOG.creep) * (d.held / DOG.rampTime);
    const k = Math.min(1, DOG.grip * dt);
    d.vx += ((len ? (input.x / len) * top : 0) - d.vx) * k;
    d.vy += ((len ? (input.y / len) * top : 0) - d.vy) * k;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.speed = Math.hypot(d.vx, d.vy);
    if (d.speed > 0.25) d.heading = turnTo(d.heading, Math.atan2(d.vy, d.vx), 11 * dt);
    d.gait += d.speed * dt * 2.5;

    // A still collie drops and fixes its eye on the nearest sheep.
    d.crouch += ((d.still > 0.45 ? 1 : 0) - d.crouch) * Math.min(1, 6 * dt);
    let near = null, best = Infinity;
    for (const s of w.sheep) {
      const q = Math.hypot(s.x - d.x, s.y - d.y);
      if (q < best) { best = q; near = s; }
    }
    const look = clamp(wrap(Math.atan2(near.y - d.y, near.x - d.x) - d.heading), -1.1, 1.1);
    d.headYaw += (look - d.headYaw) * Math.min(1, 7 * dt);
  }

  // How hard the dog presses on one sheep, 0 to 1.
  function sense(s, w) {
    const dog = w.dog;
    const dx = s.x - dog.x, dy = s.y - dog.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const ax = dx / dist, ay = dy / dist;
    const closing = Math.max(0, dog.vx * ax + dog.vy * ay);
    const offNose = Math.abs(wrap(Math.atan2(-dy, -dx) - s.heading));
    const unseen = offNose > SHEEP.blindAngle && dog.speed < 3 && s.fear < 0.2;
    let zone = (SHEEP.flight + SHEEP.flightFear * s.fear + SHEEP.flightClosing * closing) * s.nerve;
    if (s.mode === 'flee') zone *= SHEEP.flightKeep;
    zone *= 1 - HANDLER.comfort * w.trust * clamp(1 - (toHandler(s, w) - 2) / 3);   // braver beside a person
    zone *= 1 - 0.4 * clamp((dog.still - 1.5) / 5);     // a dog that stays down takes the pressure off
    if (unseen) zone *= 0.55;
    zone *= w.calm;
    return { ax, ay, dist, unseen, press: clamp((zone - dist) / (zone - 1.3)) };
  }

  function flockCentre(s, all) {
    let x = 0, y = 0;
    for (const o of all) if (o !== s) { x += o.x; y += o.y; }
    return { x: x / (all.length - 1), y: y / (all.length - 1) };
  }

  function pickAmble(s, w, centre) {
    // A few steps to fresh grass; further if the others have drifted off.
    if (w.handler && !w.parked && w.trust) centre = w.handler;        // dog-broke sheep drift back to the person
    const apart = Math.hypot(centre.x - s.x, centre.y - s.y);
    for (let i = 0; i < 12; i++) {
      const a = rand(-Math.PI, Math.PI), r = rand(0.8, 2.4);
      const pull = apart > 4 ? 0.6 : 0.1;
      const x = s.x + (centre.x - s.x) * pull + Math.cos(a) * r;
      const y = s.y + (centre.y - s.y) * pull + Math.sin(a) * r;
      if (fence(w, x, y).gap > 1.6 && Math.hypot(x - w.dog.x, y - w.dog.y) > SHEEP.flight * s.nerve + 1
          && !(w.handler && Math.hypot(x - w.handler.x, y - w.handler.y) < 1.5)) {
        s.tx = x; s.ty = y;
        return true;
      }
    }
    return false;
  }

  function fleeVector(s, w, seen, centre) {
    const p = s.pressure;
    // They leave as a group: near its mates, a sheep mostly goes the way that takes the
    // whole bunch from the dog, even if that means squeezing past it.
    const cx = centre.x - s.x, cy = centre.y - s.y, cd = Math.hypot(cx, cy) || 0.001;
    const herd = 0.7 * clamp((9 - cd) / 3);
    const fx = (s.x + 2 * centre.x) / 3 - w.dog.x, fy = (s.y + 2 * centre.y) / 3 - w.dog.y;
    const fd = Math.hypot(fx, fy) || 0.001;
    const ax = seen.ax * (1 - herd) + (fx / fd) * herd, ay = seen.ay * (1 - herd) + (fy / fd) * herd;
    let vx = ax * (0.6 + p), vy = ay * (0.6 + p);

    // Safety in numbers: they run as one bunch, about a body length apart. If the dog
    // is in between, a cut-off sheep swings round it to get back.
    const pastDog = (cx * seen.ax + cy * seen.ay) / cd < -0.5 && seen.dist < cd;
    const join = clamp((cd - 1.2) / 2.5) * 1.9;
    if (pastDog) {
      const a = rejoinDir(s, seen, centre);
      vx += Math.cos(a) * join * 0.7; vy += Math.sin(a) * join * 0.7;
    } else {
      vx += (cx / cd) * join; vy += (cy / cd) * join;
    }

    // Under pressure they make for the person, going round the dog if it is in the way.
    if (w.handler) {
      const hd = toHandler(s, w), pull = HANDLER.pull * w.trust * clamp((hd - 1.6) / 3);
      const a = rejoinDir(s, seen, w.handler);
      vx += Math.cos(a) * pull; vy += Math.sin(a) * pull;
    }

    for (const o of w.sheep) {
      if (o === s) continue;
      if (o.mode === 'flee') { vx += o.vx * 0.045; vy += o.vy * 0.045; }
      const ox = s.x - o.x, oy = s.y - o.y, od = Math.hypot(ox, oy) || 0.001;
      if (od < 1.5) {
        const push = ((1.5 - od) / 1.5) * 1.3;
        vx += (ox / od) * push; vy += (oy / od) * push;
      }
    }

    // Fence: turn along it instead of running into it, and commit to a side.
    const edge = fence(w, s.x, s.y), { ux, uy } = edge, tx = -uy, ty = ux;
    const gap = edge.gap - SHEEP_R;
    const wall = clamp(1 - gap / 3);
    const awaySide = seen.ax * tx + seen.ay * ty;
    if (wall > 0.25) {
      if (!s.side) {
        let lean = vx * tx + vy * ty + 0.6 * (Math.cos(s.heading) * tx + Math.sin(s.heading) * ty);
        for (const o of w.sheep) {      // go the way the others are already going
          if (o !== s && o.side && Math.hypot(o.x - s.x, o.y - s.y) < 6) lean += o.side * 2;
        }
        s.side = lean >= 0 ? 1 : -1;
      }
      if ((ax * tx + ay * ty) * s.side < -0.35) s.side = -s.side;
      const ahead = awaySide * s.side;          // 1: dog right behind, 0: level with it
      const dogOutside = seen.ax * ux + seen.ay * uy < 0;
      // It trusts the fence, and holds to it until the dog is nearly at its shoulder.
      const inward = -(vx * ux + vy * uy);
      if (inward > 0 && ahead > 0.4) {
        const hold = 0.85 * wall * clamp((seen.dist - 2) / 1.5);
        vx += ux * inward * hold; vy += uy * inward * hold;
      }
      // Dog comes past the shoulder on the fence side: check, spin inward, go back.
      if (dogOutside && ahead < 0.55 && seen.dist < 4.5 && s.speed > 2 && s.pivot <= -1) {
        s.pivot = 0.5;
        s.pivotDir = Math.atan2(-ty * s.side - uy * 0.7, -tx * s.side - ux * 0.7);
        s.side = -s.side;
      }
      const out = vx * ux + vy * uy;
      if (out > 0) {
        vx += (-ux * out + tx * s.side * out * 0.9) * wall;
        vy += (-uy * out + ty * s.side * out * 0.9) * wall;
      }
      // Ease off the rails gradually; a hard threshold here makes them zigzag.
      const rub = 0.6 * clamp(1 - gap / 0.6);
      vx -= ux * rub; vy -= uy * rub;
    } else {
      s.side = 0;
    }
    return { x: vx, y: vy };
  }

  // Heading for a place of safety (mates or handler): round the dog, not past its nose.
  function rejoinDir(s, seen, goal) {
    const cd = Math.hypot(goal.x - s.x, goal.y - s.y) || 0.001;
    let vx = (goal.x - s.x) / cd, vy = (goal.y - s.y) / cd;
    const near = clamp((SHEEP.flight + 4 - seen.dist) / 3);
    const toward = -(vx * seen.ax + vy * seen.ay);
    if (near > 0 && toward > 0) {
      const tx = -seen.ay, ty = seen.ax;
      const side = vx * tx + vy * ty >= 0 ? 1 : -1;
      vx += (seen.ax * toward + tx * side * toward) * near;
      vy += (seen.ay * toward + ty * side * toward) * near;
    }
    return Math.atan2(vy, vx);
  }

  function stepSheep(s, w, dt) {
    const dog = w.dog;
    const seen = sense(s, w);
    const centre = flockCentre(s, w.sheep);
    const apart = Math.hypot(centre.x - s.x, centre.y - s.y);
    s.direct = seen.press;

    // Alarm spreads: one sheep running sets off the ones beside it.
    let caught = 0;
    for (const o of w.sheep) {
      if (o !== s && o.mode === 'flee' && Math.hypot(o.x - s.x, o.y - s.y) < 7) {
        caught = Math.max(caught, o.direct * 0.55);
      }
    }
    s.pressure = Math.max(s.direct, caught);
    const p = s.pressure;
    s.fear += (p - s.fear) * Math.min(1, (p > s.fear ? 3 : 0.22) * dt);
    s.timer -= dt;
    s.pivot = Math.max(-1, s.pivot - dt);       // below zero: rest before the next one

    // Decide.
    if (p > 0.05) {
      s.mode = 'flee';
      s.settle = 0.5 + s.fear * 0.8;
    } else if (s.mode === 'flee') {
      s.settle -= dt;
      if (s.settle <= 0) { s.mode = 'alert'; s.timer = 1.5 + s.fear * 5; }
    } else if (apart > (s.mode === 'rejoin' ? 2.8 : 5)) {
      s.mode = 'rejoin';      // a sheep on its own is an unhappy sheep
    } else {
      if (s.mode === 'rejoin') { s.mode = 'look'; s.timer = rand(1, 2.5); }
      const watching = !seen.unseen && seen.dist < SHEEP.notice * s.nerve && dog.still < 2.5;
      if (watching && s.mode !== 'alert') { s.mode = 'alert'; s.timer = rand(1, 2.5); }
      else if (watching) s.timer = Math.max(s.timer, 0.6);
      else if (s.timer <= 0) {
        const roll = Math.random();
        if (s.mode === 'graze' && roll < 0.65 && pickAmble(s, w, centre)) {
          s.mode = 'amble'; s.timer = 6;
        } else if (s.mode === 'graze' && roll > 0.8) {
          s.mode = 'look'; s.timer = rand(1, 2.5);
        } else {
          s.mode = 'graze'; s.timer = rand(2.5, 8);
        }
      }
    }

    // Act.
    let want = 0, dir = s.heading, turn = 2.2, accel = 3, brake = 9;
    let yaw = 0, down = 0;
    const toDog = Math.atan2(dog.y - s.y, dog.x - s.x);

    if (s.mode === 'flee') {
      const v = fleeVector(s, w, seen, centre);
      dir = Math.atan2(v.y, v.x) + Math.sin(w.time * 1.7 + s.wobble) * 0.1;
      want = p > 0.05 ? 0.6 + (SHEEP.run - 0.6) * Math.pow(p, 0.8) : 1.1 * Math.min(1, s.settle);
      turn = 3.5 + 5 * p; accel = 5 + 8 * p;
      if (s.pivot > 0) {
        dir = s.pivotDir; turn = 11; accel = 15; brake = 32;
        want = Math.abs(wrap(dir - s.heading)) > 0.45 ? 1.2 : SHEEP.run;   // prop, spin, go
      }
    } else if (s.mode === 'alert') {
      // Squares up to the dog and sidles back to its mates.
      if (apart > 3.2) {
        dir = Math.atan2(centre.y - s.y, centre.x - s.x); want = 0.9;
      } else if (w.handler && !w.parked && toHandler(s, w) > 3.5) {
        dir = rejoinDir(s, seen, w.handler); want = 1.1;      // unsure: stay by the person
      } else {
        dir = toDog; turn = 1.6;
      }
      yaw = clamp(wrap(toDog - s.heading), -1.3, 1.3);
    } else if (s.mode === 'rejoin') {
      dir = rejoinDir(s, seen, centre); want = 2.4 + 2.4 * s.fear; turn = 5; accel = 6;
      yaw = seen.dist < SHEEP.notice ? clamp(wrap(toDog - s.heading), -0.9, 0.9) : 0;
    } else if (s.mode === 'amble') {
      dir = Math.atan2(s.ty - s.y, s.tx - s.x); want = SHEEP.walk; down = 0.55;
      if (Math.hypot(s.tx - s.x, s.ty - s.y) < 0.35) { s.mode = 'graze'; s.timer = rand(3, 8); }
    } else if (s.mode === 'look') {
      yaw = Math.sin(w.time * 0.9 + s.wobble) * 0.9;
    } else {
      down = 1; yaw = Math.sin(w.time * 0.6 + s.wobble) * 0.4;
    }

    s.heading = wrap(turnTo(s.heading, dir, turn * dt));
    want *= Math.max(0.2, Math.cos(wrap(dir - s.heading)));   // slow into turns
    s.speed += clamp(want - s.speed, -brake * dt, accel * dt);
    s.vx = Math.cos(s.heading) * s.speed;
    s.vy = Math.sin(s.heading) * s.speed;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (w.drift && s.speed > 0.8) { s.x -= (s.vy / s.speed) * w.drift * dt; s.y += (s.vx / s.speed) * w.drift * dt; }
    s.gait += s.speed * dt * 3.6;
    s.headYaw += (yaw - s.headYaw) * Math.min(1, 6 * dt);
    s.headDown += (down - s.headDown) * Math.min(1, 5 * dt);
  }

  function separate(a, b, min, shareA) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.001;
    if (d >= min) return;
    const push = min - d;
    a.x -= (dx / d) * push * shareA; a.y -= (dy / d) * push * shareA;
    b.x += (dx / d) * push * (1 - shareA); b.y += (dy / d) * push * (1 - shareA);
  }

  function keepInside(w, b, radius) {
    const { gap, ux, uy } = fence(w, b.x, b.y);
    if (gap >= radius) return;
    b.x -= ux * (radius - gap); b.y -= uy * (radius - gap);
    const out = b.vx * ux + b.vy * uy;
    if (out > 0) {
      b.vx -= ux * out; b.vy -= uy * out;
      b.speed = Math.hypot(b.vx, b.vy);
    }
  }

  function step(w, input, dt) {
    w.time += dt;
    stepDog(w, input, dt);
    for (const s of w.sheep) stepSheep(s, w, dt);
    const f = w.sheep;
    for (let i = 0; i < f.length; i++) {
      for (let j = i + 1; j < f.length; j++) separate(f[i], f[j], SHEEP_R * 2, 0.5);
      separate(w.dog, f[i], DOG_R + SHEEP_R, 0.6);
      if (w.handler) separate(w.handler, f[i], HANDLER_R + SHEEP_R, 0.15);
    }
    if (w.handler) {
      const h = w.handler, d = w.dog, dx = h.x - d.x, dy = h.y - d.y, q = Math.hypot(dx, dy) || 0.001;
      if (d.planted && q < HANDLER_R + DOG_R && h.vx * dx + h.vy * dy < 0) {       // step round a dog lying in the way
        const side = -dy * h.vx + dx * h.vy >= 0 ? 1 : -1;
        h.x -= (dy / q) * side * 2 * dt; h.y += (dx / q) * side * 2 * dt;
      }
      separate(h, d, HANDLER_R + DOG_R, d.planted ? 1 : 0);
    }
    for (const s of f) keepInside(w, s, SHEEP_R);
    keepInside(w, w.dog, DOG_R);
    if (w.handler) keepInside(w, w.handler, HANDLER_R);
  }

  globalThis.Sim = { PEN, createWorld, step, fence, clamp, wrap, turnTo, flockCentre };
})();
