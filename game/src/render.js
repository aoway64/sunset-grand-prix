// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. The whole circuit is always on screen, so the
// track, the cars, the lap count, the speed and the chequered finish line are
// visible in every racing frame.
import { BOOSTS, CAR, FIELD, FONT, PALETTE, ROAD_HALF, TOTAL_LAPS, TRACK } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 660, top: 150, line: 34, bottom: 76 };

export function formatTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const c = Math.floor((total % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex, f) {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  // Precomputed track paths, built once.
  const roadPath = new Path2D();
  TRACK.points.forEach((p, i) => {
    if (i === 0) roadPath.moveTo(p.x, p.y);
    else roadPath.lineTo(p.x, p.y);
  });
  roadPath.closePath();
  const edgePath = (side) => {
    const path = new Path2D();
    TRACK.points.forEach((p, i) => {
      const n = TRACK.normals[i];
      const x = p.x + n.x * ROAD_HALF * side;
      const y = p.y + n.y * ROAD_HALF * side;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    path.closePath();
    return path;
  };
  const edgeLeft = edgePath(-1);
  const edgeRight = edgePath(1);

  // Trees planted outside the road, fixed positions (seeded by index, not random per frame).
  const trees = [];
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2 + 0.35;
    const rx = 520 + (i % 3) * 26;
    const ry = 265 + (i % 4) * 18;
    trees.push({ x: 640 + Math.cos(a) * rx, y: 360 + Math.sin(a) * ry, r: 13 + (i % 3) * 4 });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `700 ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawGrass() {
    context.fillStyle = PALETTE.grassA;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mowing stripes.
    context.fillStyle = PALETTE.grassB;
    for (let i = 0; i < 8; i += 1) {
      if (i % 2 === 0) context.fillRect(0, i * 90, FIELD.width, 90);
    }
    // Infield trees and a grandstand in the infield (clear of the road).
    for (const t of trees) {
      context.fillStyle = PALETTE.tree;
      context.beginPath();
      context.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.treeLight;
      context.beginPath();
      context.arc(t.x - 3, t.y - 3, t.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = PALETTE.grandstand;
    context.fillRect(580, 470, 100, 28);
    context.fillStyle = '#6d4c41';
    for (let i = 0; i < 5; i += 1) context.fillRect(585 + i * 19, 474, 13, 20);
    text('GRANDSTAND', 630, 462, 18, '#ffffff', 'center');
  }

  function drawTrack() {
    // Shoulder, asphalt, edge lines, centre dashes.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = '#23272e';
    context.lineWidth = ROAD_HALF * 2 + 14;
    context.stroke(roadPath);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = ROAD_HALF * 2;
    context.stroke(roadPath);
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = 4;
    context.stroke(edgeLeft);
    context.stroke(edgeRight);
    context.strokeStyle = PALETTE.centreDash;
    context.lineWidth = 3;
    context.setLineDash([26, 22]);
    context.stroke(roadPath);
    context.setLineDash([]);
    // Red-white kerbs on both edges for a stretch either side of the finish line.
    for (let k = -6; k < 6; k += 1) {
      const i = (k + TRACK.count) % TRACK.count;
      const p = TRACK.points[i];
      const n = TRACK.normals[i];
      const t = TRACK.tangents[i];
      for (const side of [-1, 1]) {
        context.fillStyle = (k + (side > 0 ? 1 : 0)) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
        const cx = p.x + n.x * (ROAD_HALF + 4) * side;
        const cy = p.y + n.y * (ROAD_HALF + 4) * side;
        context.save();
        context.translate(cx, cy);
        context.rotate(Math.atan2(t.y, t.x));
        context.fillRect(-7, -5, 14, 10);
        context.restore();
      }
    }
    drawFinishLine();
    drawBoosts();
  }

  function drawFinishLine() {
    const p0 = TRACK.points[0];
    const n = TRACK.normals[0];
    const t = TRACK.tangents[0];
    const ang = Math.atan2(t.y, t.x);
    const rows = 2;
    const cols = 10;
    const cell = (ROAD_HALF * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
        const along = (r - 0.5) * 11;
        const across = -ROAD_HALF + c * cell;
        context.save();
        context.translate(p0.x + t.x * along + n.x * across, p0.y + t.y * along + n.y * across);
        context.rotate(ang);
        context.fillRect(0, 0, 11, cell);
        context.restore();
      }
    }
  }

  function drawBoosts() {
    for (const frac of BOOSTS) {
      const idx = Math.floor(frac * TRACK.count) % TRACK.count;
      const p = TRACK.points[idx];
      const n = TRACK.normals[idx];
      const ang = Math.atan2(TRACK.tangents[idx].y, TRACK.tangents[idx].x);
      context.save();
      context.translate(p.x, p.y);
      context.rotate(ang);
      context.fillStyle = '#22d3ee';
      for (let k = -1; k <= 1; k += 1) {
        context.beginPath();
        context.moveTo(k * 22 - 8, -26);
        context.lineTo(k * 22 + 10, 0);
        context.lineTo(k * 22 - 8, 26);
        context.lineTo(k * 22 + 2, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
      void n;
    }
  }

  function drawCar(x, y, angle, color, number, isPlayer) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.fillRect(-CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width);
    // Wheels.
    context.fillStyle = '#111111';
    for (const [wx, wy] of [[-14, -13], [12, -13], [-14, 13], [12, 13]]) {
      context.fillRect(wx, wy, 12, 6);
    }
    // Body.
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    // Nose stripe + cockpit + spoiler.
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.fillRect(6, -3, 12, 6);
    context.fillStyle = '#1c2733';
    context.beginPath();
    context.roundRect(-6, -8, 14, 16, 4);
    context.fill();
    context.fillStyle = shade(color, 0.7);
    context.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Number.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(-2, 0, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#111111';
    context.font = `700 11px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(number), -2, 0.5);
    if (isPlayer) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, 30, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  }

  function drawCars(state) {
    const colors = [PALETTE.rivalBlue, PALETTE.rivalYellow, PALETTE.rivalPurple];
    state.rivals.forEach((r, i) => drawCar(r.x, r.y, r.angle, colors[i], i + 2, false));
    drawCar(state.player.x, state.player.y, state.player.angle, PALETTE.player, 1, true);
  }

  function drawHud(state, bestMs, countdown) {
    // Top bar.
    context.fillStyle = 'rgba(10,14,10,0.72)';
    context.fillRect(0, 0, FIELD.width, 64);
    text(`LAP ${Math.min(state.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 24, 42, 28, PALETTE.text, 'left', 'middle');
    text(`SPEED ${state.speedKmh} km/h`, 300, 42, 28, state.boostTimer > 0 ? '#22d3ee' : PALETTE.text, 'left', 'middle');
    text(`TIME ${formatTime(state.time * 1000)}`, 640, 42, 28, PALETTE.text, 'left', 'middle');
    text(`POS ${state.position}/4`, 970, 42, 28, state.position === 1 ? PALETTE.gold : PALETTE.text, 'left', 'middle');
    text(bestMs > 0 ? `BEST ${formatTime(bestMs)}` : 'BEST --:--.--', 1256, 42, 18, PALETTE.muted, 'right', 'middle');
    if (state.player.offTrack && !state.finished) {
      text('OFF TRACK — SLOW!', FIELD.width / 2, 100, 26, '#ff7043', 'center', 'middle');
    }
    if (state.boostTimer > 0) {
      text('BOOST!', FIELD.width / 2, 132, 26, '#22d3ee', 'center', 'middle');
    }
    if (countdown !== 0) {
      const n = Math.ceil(countdown);
      text(n > 0 ? String(n) : 'GO!', FIELD.width / 2, FIELD.height / 2 - 40, 110, n > 0 ? '#ff5252' : '#69f0ae', 'center', 'middle');
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(23,29,38,0.94)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 3;
    context.strokeRect(x, y, PANEL.width, height);
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.gold, 'center');
  }

  /** Paint one frame: grass, track, cars, then the HUD or a panel for the screen. */
  function draw(state, screen, bestMs, countdown) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass();
    drawTrack();
    drawCars(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('SUNSET GRAND PRIX', [
        '3 laps. Beat 3 rivals to the chequered flag.',
        '↑ / W to accelerate — hold mouse to go,',
        'steer with the pointer or ← → / A D.',
        '↓ / S brakes. Cyan pads boost. Grass slows you.',
        bestMs > 0 ? `Best race: ${formatTime(bestMs)}` : 'No best time yet — set one!',
      ], 'Press Space or click to start');
      return;
    }
    drawHud(state, bestMs, countdown || 0);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The race will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const won = state.position === 1;
      drawPanel(won ? 'You win!' : `Finished — P${state.position}`, [
        `Race time ${formatTime(state.finishMs)}`,
        state.player.lastLapMs > 0 ? `Last lap ${formatTime(state.player.lastLapMs)}` : '',
        bestMs > 0 ? `Best race ${formatTime(bestMs)}` : '',
      ].filter((l) => l !== ''), 'Press Space or click to race again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
