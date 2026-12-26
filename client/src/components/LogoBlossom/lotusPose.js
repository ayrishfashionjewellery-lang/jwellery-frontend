import { LOTUS_ROOT, lotusShapes, STATIONS } from './lotusGeometry.js';

/**
 * The blossoming itself, as pure geometry (no DOM, no WebGL).
 *
 * Every petal is the pair of strokes measured from the official artwork. Each edge point is
 * stored relative to the petal's own spine (root to tip). Closing a petal bends that spine,
 * narrows the petal around it and shortens it, always from the root: the root never moves, so a
 * petal can never detach. At progress 1 every offset is zero and the points are the measured
 * ones: the open flower is the logo's geometry, not an approximation of it.
 */

/** Back to front, as the logo overlaps them. */
export const PETALS = Object.freeze([
  'innerLeft',
  'innerRight',
  'outerLeft',
  'outerRight',
  'centre',
  'flame',
]);

/** Vertex layout: x, y, u, v, edge distance, ink (1) or petal body tint (<1), shade. */
export const FLOATS = 7;
const COLUMNS = 5;
const MARGIN = 2.5; // source px outside each edge, for antialiasing
const INSET = 2; // colour is sampled this far inside the stroke

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;

function analyse(name) {
  const [near, far] = lotusShapes[name];
  const n = STATIONS;
  const spine = new Float64Array(n * 2);
  for (let i = 0; i < n * 2; i += 1) spine[i] = (near.outer[i] + far.outer[i]) / 2;
  const lengths = new Float64Array(n);
  const directions = new Float64Array(n);
  let total = 0;
  for (let i = 1; i < n; i += 1) {
    const dx = spine[2 * i] - spine[2 * i - 2];
    const dy = spine[2 * i + 1] - spine[2 * i - 1];
    lengths[i] = Math.hypot(dx, dy);
    directions[i] = Math.atan2(dx, -dy); // 0 = straight up, positive = to the right
    total += lengths[i];
  }
  directions[0] = directions[1];
  const headings = directions.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k += 1) {
      sum += directions[k];
      count += 1;
    }
    return sum / count;
  });
  const along = new Float64Array(n);
  for (let i = 1; i < n; i += 1) along[i] = along[i - 1] + lengths[i] / total;

  // Edge points in the spine's own frame: [a, b] = along and across.
  const local = (points) => {
    const out = new Float64Array(n * 2);
    for (let i = 0; i < n; i += 1) {
      const dx = points[2 * i] - spine[2 * i];
      const dy = points[2 * i + 1] - spine[2 * i + 1];
      const sin = Math.sin(headings[i]);
      const cos = Math.cos(headings[i]);
      out[2 * i] = dx * sin - dy * cos;
      out[2 * i + 1] = dx * cos + dy * sin;
    }
    return out;
  };
  const strokes = [near, far].map((stroke) => ({
    outer: local(stroke.outer),
    inner: local(stroke.inner),
    restOuter: stroke.outer,
    restInner: stroke.inner,
    hidden: stroke.hidden,
    open: stroke.hidden.some((value) => value > 0),
  }));
  // Which side of the spine each stroke is on.
  strokes.forEach((stroke) => {
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += stroke.outer[2 * i + 1];
    stroke.side = Math.sign(sum) || 1;
  });
  return { name, strokes, lengths, directions, headings, along, origin: [spine[0], spine[1]] };
}

const models = Object.fromEntries(PETALS.map((name) => [name, analyse(name)]));
const mirrored = { innerLeft: -1, outerLeft: -1, innerRight: 1, outerRight: 1 };

const bodyVertices = STATIONS * 2;
const strokeVertices = STATIONS * COLUMNS;
const petalVertices = bodyVertices + 2 * strokeVertices;
export const VERTEX_COUNT = petalVertices * PETALS.length;

/** Triangles for the whole flower, back to front: each petal's body, then its two strokes. */
export function buildIndices() {
  const indices = [];
  const grid = (base, columns) => {
    for (let i = 0; i < STATIONS - 1; i += 1) {
      for (let c = 0; c < columns - 1; c += 1) {
        const a = base + i * columns + c;
        indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
      }
    }
  };
  PETALS.forEach((name, p) => {
    const base = p * petalVertices;
    if (name !== 'flame') grid(base, 2);
    grid(base + bodyVertices, COLUMNS);
    grid(base + bodyVertices + strokeVertices, COLUMNS);
  });
  return new Uint16Array(indices);
}

const point = { x: 0, y: 0 };

/**
 * Writes one petal's vertices for `progress` (0 = closed in the bud, 1 = exactly the logo).
 * `bud` is that petal's closed pose (config/logoBlossom.js).
 */
function writePetal(out, offset, model, progress, bud) {
  const n = STATIONS;
  const { strokes, lengths, directions, headings, along, origin } = model;
  const side = mirrored[model.name] ?? 0;
  const solid = model.name === 'flame';
  const whole = smooth(clamp01(progress));
  const length = mix(bud.length, 1, whole);
  const weight = mix(bud.weight, 1, whole);
  // Continuation of the strokes the logo leaves open: held until a neighbour covers it.
  const lead = (1 - smooth(clamp01((progress - 0.72) / 0.28))) * bud.root;
  const tint = (1 - whole) * bud.tint;
  const shade = mix(bud.shade, 1, whole);

  let sx = origin[0];
  let sy = origin[1];
  let body = offset;
  const first = offset + bodyVertices * FLOATS;
  const second = first + strokeVertices * FLOATS;

  for (let i = 0; i < n; i += 1) {
    const u = along[i];
    // The base opens first and the tip follows: a petal unfurls, it does not swing like a hand.
    const open = smooth(clamp01(progress * (1 + bud.lag) - bud.lag * u));
    const closed = side * (bud.lean + bud.curl * u);
    const turn = (closed - headings[i]) * (1 - open);
    const direction = directions[i] + turn;
    sx += Math.sin(direction) * lengths[i] * length;
    sy -= Math.cos(direction) * lengths[i] * length;
    const sin = Math.sin(headings[i] + turn);
    const cos = Math.cos(headings[i] + turn);
    const width = mix(bud.width, 1, open);
    const place = (a, b) => {
      point.x = sx + a * sin + b * cos;
      point.y = sy - a * cos + b * sin;
    };

    for (let k = 0; k < 2; k += 1) {
      const stroke = strokes[k];
      const oa = stroke.outer[2 * i] * length;
      const ob = stroke.outer[2 * i + 1] * width;
      // Stroke thickness is carried over, not squeezed with the petal, so the gold stays gold.
      let ta = (stroke.inner[2 * i] - stroke.outer[2 * i]) * weight;
      let tb = (stroke.inner[2 * i + 1] - stroke.outer[2 * i + 1]) * weight;
      let thick = Math.hypot(ta, tb);
      if (solid) {
        ta = -oa;
        tb = -ob;
        thick = Math.hypot(ta, tb);
      }
      const least = stroke.open ? lead * Math.min(1, u * 5) : 0;
      if (thick < least) {
        ta = 0;
        tb = -stroke.side * least;
        thick = least;
      }
      // A stroke that has thinned to nothing must vanish, not linger as an antialiased hairline.
      const thin = Math.max(0, 2 - thick * (solid ? 1.5 : 1));
      const fade = solid ? thin * (1 - whole) : stroke.hidden[i] > 0 ? thin : 0;
      const na = thick > 0.05 ? ta / thick : 0;
      const nb = thick > 0.05 ? tb / thick : -stroke.side;

      const ox = stroke.restOuter[2 * i];
      const oy = stroke.restOuter[2 * i + 1];
      const dx = stroke.restInner[2 * i] - ox;
      const dy = stroke.restInner[2 * i + 1] - oy;
      const rest = Math.hypot(dx, dy) || 1;
      const inset = Math.min(0.5, INSET / rest);

      let at = (k ? second : first) + i * COLUMNS * FLOATS;
      for (let c = 0; c < COLUMNS; c += 1) {
        const across =
          c === 0 ? -MARGIN : c === 1 ? 0 : c === 2 ? thick / 2 : c === 3 ? thick : thick + MARGIN;
        const reach = solid ? Math.min(across, thick) : across;
        place(oa + na * reach, ob + nb * reach);
        const sample = c < 2 ? inset : c === 2 ? 0.5 : 1 - inset;
        out[at] = point.x;
        out[at + 1] = point.y;
        out[at + 2] = ox + dx * sample;
        out[at + 3] = oy + dy * sample;
        out[at + 4] = solid ? reach : c === 0 || c === 4 ? -MARGIN : c === 2 ? thick / 2 : 0;
        out[at + 4] -= fade;
        out[at + 5] = 1;
        out[at + 6] = shade;
        at += FLOATS;
      }

      place(oa + (na * thick) / 2, ob + (nb * thick) / 2);
      out[body] = point.x;
      out[body + 1] = point.y;
      out[body + 2] = ox;
      out[body + 3] = oy;
      out[body + 4] = 1000;
      out[body + 5] = tint * mix(1, 0.35, u);
      out[body + 6] = 1;
      body += FLOATS;
    }
  }
}

/** Fills `out` with the whole flower. `open` maps each petal to its progress. */
export function writeFlower(out, open, bud) {
  PETALS.forEach((name, index) => {
    writePetal(out, index * petalVertices * FLOATS, models[name], open[name], bud[name]);
  });
  return out;
}

export { LOTUS_ROOT };
