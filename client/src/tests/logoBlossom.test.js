import { describe, expect, it, vi } from 'vitest';

import { buildLogoBlossomTimeline } from '../components/LogoBlossom/buildLogoBlossomTimeline.js';
import { LOTUS_ROOT, lotusShapes, STATIONS } from '../components/LogoBlossom/lotusGeometry.js';
import {
  buildIndices,
  FLOATS,
  PETALS,
  VERTEX_COUNT,
  writeFlower,
} from '../components/LogoBlossom/lotusPose.js';
import { BLOSSOM_TIMING, BUD } from '../config/logoBlossom.js';

const COLUMNS = 5;
const PER_PETAL = STATIONS * 2 + 2 * STATIONS * COLUMNS;

const every = (value) => Object.fromEntries(PETALS.map((name) => [name, value]));
const pose = (value) => writeFlower(new Float32Array(VERTEX_COUNT * FLOATS), every(value), BUD);

/** A drawn stroke vertex: column 1 is the outer edge, column 3 the inner edge. */
function vertex(data, petal, stroke, station, column) {
  const index =
    PETALS.indexOf(petal) * PER_PETAL +
    STATIONS * 2 +
    stroke * STATIONS * COLUMNS +
    station * COLUMNS +
    column;
  return [data[index * FLOATS], data[index * FLOATS + 1]];
}

function worstDistance(data) {
  let worst = 0;
  for (const petal of PETALS) {
    lotusShapes[petal].forEach((stroke, side) => {
      for (let i = 0; i < STATIONS; i += 1) {
        for (const [column, edge] of [
          [1, stroke.outer],
          [3, stroke.inner],
        ]) {
          if (petal === 'flame' && column === 3) continue; // the flame's axis, not an edge
          const [x, y] = vertex(data, petal, side, i, column);
          worst = Math.max(worst, Math.hypot(x - edge[2 * i], y - edge[2 * i + 1]));
        }
      }
    });
  }
  return worst;
}

describe('lotus pose', () => {
  it('opens into exactly the edges measured from the official logo', () => {
    expect(worstDistance(pose(1))).toBeLessThan(0.01); // source pixels
    expect(worstDistance(pose(0))).toBeGreaterThan(100);
  });

  it('keeps every petal attached to the root at every moment', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const data = pose(t);
      expect(data.every(Number.isFinite)).toBe(true);
      for (const petal of PETALS.filter((name) => name !== 'flame')) {
        const [x, y] = vertex(data, petal, 0, 0, 1);
        expect(Math.hypot(x - LOTUS_ROOT.x, y - LOTUS_ROOT.y)).toBeLessThan(1);
      }
    }
  });

  it('is compact when closed and moves continuously', () => {
    const width = (data) => {
      const xs = PETALS.flatMap((petal) =>
        Array.from({ length: STATIONS }, (_, i) => vertex(data, petal, 1, i, 1)[0]),
      );
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(width(pose(0))).toBeLessThan(width(pose(1)) * 0.25);
    let last = pose(0);
    for (let t = 0.01; t <= 1.001; t += 0.01) {
      const next = pose(Math.min(1, t));
      for (let v = 0; v < VERTEX_COUNT; v += 7) {
        const i = v * FLOATS;
        expect(Math.hypot(next[i] - last[i], next[i + 1] - last[i + 1])).toBeLessThan(15);
      }
      last = next;
    }
  });

  it('indexes only existing vertices', () => {
    expect(Math.max(...buildIndices())).toBe(VERTEX_COUNT - 1);
  });
});

function parts(draw) {
  const el = () => {
    const node = document.createElement('div');
    node.append(document.createElement('img'));
    return node;
  };
  const names = ['logo', 'flower', 'canvas', 'art', 'wordmark', 'jewels', 'lineLeft', 'lineRight'];
  return { ...Object.fromEntries(names.map((name) => [name, el()])), draw };
}

describe('logo blossom timeline', () => {
  it('draws the closed bud first and never shows the finished lotus before it', () => {
    const poses = [];
    const logo = parts((open) => poses.push({ ...open }));
    const tl = buildLogoBlossomTimeline(logo).pause();
    expect(poses).toEqual([every(0)]);
    expect(logo.art.style.opacity).toBe('0');
    expect(logo.canvas.style.opacity).toBe('0');
    tl.time(BLOSSOM_TIMING.settle.at - 0.01);
    expect(logo.art.style.opacity).toBe('0');
    tl.kill();
  });

  it('ends on the untouched artwork, with the drawing gone', () => {
    const draw = vi.fn();
    const logo = parts(draw);
    const tl = buildLogoBlossomTimeline(logo).pause();
    tl.time(BLOSSOM_TIMING.settle.at);
    expect(draw.mock.lastCall[0]).toMatchObject(every(1)); // fully open before the hand-over
    tl.progress(1);
    expect(logo.art.style.opacity).toBe('1');
    expect(logo.canvas.style.visibility).toBe('hidden');
    expect(logo.flower.style.transform).toBe('');
    for (const part of [logo.wordmark, logo.jewels]) {
      expect(part.style.opacity).toBe('1');
      expect(part.style.transform).toBe('');
    }
    expect(tl.duration()).toBeLessThan(BLOSSOM_TIMING.end);
    tl.kill();
  });

  it('completes centre, then inner, then outer petals, all overlapping', () => {
    const { centre, inner, outer, settle, wordmark, jewels } = BLOSSOM_TIMING;
    const end = (stage) => stage.at + stage.duration + (stage.stagger ?? 0);
    expect(end(centre)).toBeLessThan(end(inner));
    expect(end(inner)).toBeLessThan(end(outer));
    expect(end(outer)).toBeLessThanOrEqual(settle.at);
    expect(wordmark.at).toBeLessThan(end(outer));
    expect(jewels.at).toBeGreaterThan(wordmark.at);
  });

  it('unveils the artwork itself where the flower cannot be drawn', () => {
    const logo = parts(null);
    const tl = buildLogoBlossomTimeline(logo).pause();
    expect(logo.art.style.opacity).toBe('0');
    tl.progress(1);
    expect(logo.art.style.opacity).toBe('1');
    tl.kill();
  });
});
