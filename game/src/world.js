// The race rules and state, with no drawing and no browser in it: the player's
// car (free-steering arcade physics on a closed circuit), three AI rivals that
// follow the centreline, lap counting by unwrapped track progress, boost pads,
// off-track slowdown, timer and finishing position. step() advances one fixed
// step and returns what happened as bit flags.

import { BOOSTS, CAR, FIELD, ROAD_HALF, TOTAL_LAPS, TRACK } from './config.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_BOOST = 4;

const N = TRACK.count;

function pointAt(distance) {
  const d = ((distance % TRACK.total) + TRACK.total) % TRACK.total;
  let lo = 0;
  let hi = N;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (TRACK.cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, N - 1);
  const seg = TRACK.cum[i + 1] - TRACK.cum[i] || 1;
  const f = Math.min(1, Math.max(0, (d - TRACK.cum[i]) / seg));
  const a = TRACK.points[i];
  const b = TRACK.points[(i + 1) % N];
  const tan = TRACK.tangents[i];
  const nor = TRACK.normals[i];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, angle: Math.atan2(tan.y, tan.x), nx: nor.x, ny: nor.y, index: i };
}

function nearestIndex(x, y, hint) {
  let best = hint;
  let bestD = Infinity;
  for (let k = -40; k <= 40; k += 1) {
    const i = (hint + k + N) % N;
    const p = TRACK.points[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the car is a long way off (spun out, cut a corner), the window search
  // can lock onto the wrong side of the circuit: fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < N; i += 1) {
      const p = TRACK.points[i];
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

export function createWorld(random) {
  const rivals = [
    { color: 0, speed: 355, lat: -28, phase: 0.0, progress: 0, x: 0, y: 0, angle: 0 },
    { color: 1, speed: 340, lat: 26, phase: 2.1, progress: 0, x: 0, y: 0, angle: 0 },
    { color: 2, speed: 325, lat: -8, phase: 4.2, progress: 0, x: 0, y: 0, angle: 0 },
  ];
  const player = { x: 0, y: 0, angle: 0, speed: 0, lat: 0, nearest: 0, progress: 0, lastLapMs: 0, offTrack: false };
  const state = {
    player,
    rivals,
    lap: 1,
    time: 0,
    finished: false,
    finishMs: 0,
    position: 4,
    speedKmh: 0,
    boostTimer: 0,
    boostCooldown: 0,
    countdown: 0,
  };
  let unwrapped = 0;
  let lastCum = 0;
  let lapStart = 0;

  function placeOnTrack(car, distance, lat) {
    const p = pointAt(distance);
    car.x = p.x + p.nx * lat;
    car.y = p.y + p.ny * lat;
    car.angle = p.angle;
    return p;
  }

  function reset() {
    // Grid: player at the back, rivals ahead, all just behind the finish line.
    placeOnTrack(player, TRACK.total - 46, -30);
    player.speed = 0;
    player.progress = 0;
    player.lastLapMs = 0;
    player.offTrack = false;
    const grid = [26, 78, 130];
    rivals.forEach((r, i) => {
      r.progress = TRACK.total - grid[i];
      const p = placeOnTrack(r, r.progress, r.lat);
      r.x = p.x;
      r.y = p.y;
      r.angle = p.angle;
    });
    state.lap = 1;
    state.time = 0;
    state.finished = false;
    state.finishMs = 0;
    state.position = 4;
    state.speedKmh = 0;
    state.boostTimer = 0;
    state.boostCooldown = 0;
    unwrapped = 0;
    lastCum = TRACK.total - 46;
    lapStart = 0;
    player.nearest = 0;
  }

  function stepRivals(dt) {
    for (const r of rivals) {
      if (state.finished) break;
      r.progress += r.speed * dt;
      const lat = r.lat + Math.sin(state.time * 0.7 + r.phase) * 14;
      const p = placeOnTrack(r, r.progress, lat);
      r.x = p.x;
      r.y = p.y;
      r.angle = p.angle;
    }
  }

  /**
   * One fixed step. `input` is { steer: -1..1, throttle: 0..1, brake: 0..1 }.
   * With `harmless` set (the title screen's backdrop) the car cruises on its
   * own and nothing scores. Returns EVENT_* flags.
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (state.finished) return events;
    state.time += dt;
    if (state.boostTimer > 0) state.boostTimer -= dt;
    if (state.boostCooldown > 0) state.boostCooldown -= dt;

    // --- player physics ---
    if (harmless) {
      player.speed = Math.min(player.speed + 120 * dt, 200);
      const p = pointAt(player.progress + player.speed * dt);
      player.progress += player.speed * dt;
      player.x = p.x + p.nx * player.lat;
      player.y = p.y + p.ny * player.lat;
      player.angle = p.angle;
    } else {
      const maxSpeed = state.boostTimer > 0 ? CAR.boostSpeed : CAR.maxSpeed;
      if (input.throttle > 0) player.speed += CAR.accel * input.throttle * dt;
      if (input.brake > 0) {
        player.speed -= (player.speed > 20 ? CAR.brake : CAR.accel * 0.6) * input.brake * dt;
      }
      // Drag + rolling resistance; hard steering scrubs speed, as in a real car.
      player.speed -= player.speed * 0.25 * dt;
      if (Math.abs(input.steer) > 0.7) player.speed -= player.speed * 0.35 * dt;
      const near = nearestIndex(player.x, player.y, player.nearest);
      player.nearest = near.index;
      const p = TRACK.points[near.index];
      const dx = player.x - p.x;
      const dy = player.y - p.y;
      const nor = TRACK.normals[near.index];
      player.lat = dx * nor.x + dy * nor.y;
      player.offTrack = Math.abs(player.lat) > ROAD_HALF;
      if (player.offTrack) {
        // Grass and gravel: heavy drag and a low cap.
        player.speed -= player.speed * 1.6 * dt;
        if (player.speed > CAR.offTrackMax) player.speed = Math.max(CAR.offTrackMax, player.speed - 300 * dt);
      }
      if (player.speed > maxSpeed) player.speed = maxSpeed;
      if (player.speed < -CAR.reverseMax) player.speed = -CAR.reverseMax;
      // Steering: sharper at low speed, gentler flat-out.
      const steerAuthority = 1 - Math.min(0.55, Math.abs(player.speed) / CAR.maxSpeed * 0.55);
      player.angle += input.steer * CAR.steerRate * steerAuthority * dt * (player.speed >= 0 ? 1 : -1);
      // Arcade road-hold: while on the asphalt the car eases toward the road's
      // direction, so a corner at racing speed follows the circuit instead of
      // running wide onto the grass. Steering still decides the line; off the
      // road there is no help, and the driver must steer back.
      if (!player.offTrack) {
        const tan = TRACK.tangents[near.index];
        const roadAngle = Math.atan2(tan.y, tan.x);
        let roadDiff = roadAngle - player.angle;
        while (roadDiff > Math.PI) roadDiff -= Math.PI * 2;
        while (roadDiff < -Math.PI) roadDiff += Math.PI * 2;
        player.angle += roadDiff * Math.min(1, 1.6 * dt);
      }
      player.x += Math.cos(player.angle) * player.speed * dt;
      player.y += Math.sin(player.angle) * player.speed * dt;
      // Keep the car inside the field.
      player.x = Math.min(FIELD.width - 30, Math.max(30, player.x));
      player.y = Math.min(FIELD.height - 30, Math.max(30, player.y));
      // Unwrapped progress along the centreline (only counts while on/near the road,
      // so cutting across the infield cannot fake a lap).
      if (!player.offTrack || Math.abs(player.lat) < ROAD_HALF + 45) {
        const cum = TRACK.cum[near.index];
        let delta = cum - lastCum;
        if (delta > TRACK.total / 2) delta -= TRACK.total;
        if (delta < -TRACK.total / 2) delta += TRACK.total;
        unwrapped += delta;
        lastCum = cum;
        player.progress = unwrapped;
      }
      // Boost pads.
      if (state.boostCooldown <= 0) {
        for (const frac of BOOSTS) {
          const pad = frac * TRACK.total;
          const along = ((unwrapped % TRACK.total) + TRACK.total) % TRACK.total;
          const gap = Math.abs(along - pad);
          if (gap < 26 && Math.abs(player.lat) < 34) {
            player.speed = Math.min(CAR.boostSpeed, player.speed + 170);
            state.boostTimer = 0.9;
            state.boostCooldown = 2;
            events |= EVENT_BOOST;
            break;
          }
        }
      }
      // Lap + finish.
      const lapNow = Math.floor(unwrapped / TRACK.total) + 1;
      if (lapNow > state.lap && lapNow <= TOTAL_LAPS) {
        state.lap = lapNow;
        player.lastLapMs = Math.round((state.time - lapStart) * 1000);
        lapStart = state.time;
        events |= EVENT_LAP;
      }
      if (unwrapped >= TOTAL_LAPS * TRACK.total) {
        state.finished = true;
        state.finishMs = Math.round(state.time * 1000);
        events |= EVENT_FINISH;
      }
    }

    stepRivals(dt);
    // Position: distance covered since the start of the race. Rivals started
    // on the grid ahead of the player, so each rival's covered distance is its
    // progress minus its own grid slot (TRACK.total - grid[i], grid = 26/78/130).
    const grid = [26, 78, 130];
    const playerTotal = Math.max(0, player.progress);
    let pos = 1;
    rivals.forEach((r, i) => {
      if (r.progress - (TRACK.total - grid[i]) > playerTotal) pos += 1;
    });
    state.position = pos;
    state.speedKmh = Math.round(Math.abs(player.speed) * 0.62);
    return events;
  }

  reset();
  return { state, reset, step };
}
