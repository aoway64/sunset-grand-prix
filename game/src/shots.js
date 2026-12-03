// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (aim at a
// point ahead on the centreline, full throttle on straights, brake for
// corners), so the frame is what a real race looks like and the same seed
// always gives the same frame.
import { STEP, TRACK } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 10;
const END_LIMIT_SECONDS = 150;

function pointAt(distance) {
  const d = ((distance % TRACK.total) + TRACK.total) % TRACK.total;
  let lo = 0;
  let hi = TRACK.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (TRACK.cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, TRACK.count - 1);
  const seg = TRACK.cum[i + 1] - TRACK.cum[i] || 1;
  const f = Math.min(1, Math.max(0, (d - TRACK.cum[i]) / seg));
  const a = TRACK.points[i];
  const b = TRACK.points[(i + 1) % TRACK.count];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function autopilot(state) {
  const p = state.player;
  // Off the road: rejoin at the nearest centreline point instead of chasing
  // a point ahead on a frozen progress count. On the road: aim ahead, brake
  // for corners instead of carrying full speed into them.
  const target = p.offTrack
    ? TRACK.points[p.nearest]
    : pointAt(p.progress + (p.speed > 320 ? 340 : 260));
  const want = Math.atan2(target.y - p.y, target.x - p.x);
  let diff = want - p.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.6));
  const cornering = Math.abs(diff) > 0.45;
  return {
    steer,
    throttle: cornering && p.speed > 260 ? 0 : 1,
    brake: cornering && p.speed > 260 ? 0.8 : 0,
  };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it and the best race time to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    const events = world.step(STEP, autopilot(world.state), false);
    if (events & EVENT_FINISH) break;
  }
  const over = world.state.finished;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: over ? world.state.finishMs : 0 };
}
