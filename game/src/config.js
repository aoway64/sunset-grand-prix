// Sunset Grand Prix — every tuning number and colour in one place.
// Top-down circuit racer on a fixed 1280x720 logical field; the renderer
// scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A 3-lap race. */
export const TOTAL_LAPS = 3;

/** Road half-width in px (road is 150 px wide). */
export const ROAD_HALF = 75;

export const CAR = {
  length: 44,
  width: 22,
  accel: 460,
  brake: 760,
  maxSpeed: 430,
  boostSpeed: 520,
  offTrackMax: 150,
  reverseMax: 120,
  steerRate: 3.4,
  grip: 3.2,
};

/** Seconds of countdown before the lights go out. */
export const COUNTDOWN = 3;

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-grand-prix.best-ms';

/** The circuit centreline: a closed loop of N points with tangents, normals and arc lengths. */
function buildTrack() {
  const N = 360;
  const cx = 640;
  const cy = 360;
  const rx = 440;
  const ry = 250;
  // A clean ellipse: the wobble in an earlier version pinched the radius below
  // what the steering could hold at racing speed, and cars ran off the road.
  const pts = [];
  for (let i = 0; i < N; i += 1) {
    const t = (i / N) * Math.PI * 2;
    pts.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
  }
  const cum = [0];
  for (let i = 1; i <= N; i += 1) {
    const a = pts[i - 1];
    const b = pts[i % N];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cum[N];
  const tangents = [];
  const normals = [];
  for (let i = 0; i < N; i += 1) {
    const a = pts[(i - 1 + N) % N];
    const b = pts[(i + 1) % N];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    tangents.push({ x: dx / len, y: dy / len });
    normals.push({ x: -dy / len, y: dx / len });
  }
  return { points: pts, tangents, normals, cum, total, count: N };
}

export const TRACK = buildTrack();

/** Boost pads: fractions along the lap, dead centre of the road — both sit on
 * the flat top/bottom straights (fractions 0.25/0.75), never before a corner. */
export const BOOSTS = [0.25, 0.75];

export const PALETTE = {
  backdrop: '#10160f',
  grassA: '#2e7d32',
  grassB: '#2a7130',
  grassDark: '#256b2c',
  asphalt: '#3a3f46',
  asphaltEdge: '#e8e8e8',
  curbRed: '#d43d2a',
  curbWhite: '#f5f5f5',
  centreDash: '#f7d154',
  grandstand: '#8d6e63',
  tree: '#1d5c26',
  treeLight: '#2f8f3a',
  player: '#e63946',
  rivalBlue: '#2979ff',
  rivalYellow: '#ffb300',
  rivalPurple: '#8e24aa',
  panel: '#171d26',
  text: '#f2f5f0',
  muted: '#aab3ad',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
