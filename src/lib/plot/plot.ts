// Turns a finished design into the strokes the pen draws, in paper millimetres (origin top-left, y down).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaperIcon } from '../../components/PaperIcon';
import { FORMATS, HANDS, penOf } from '../../data/catalog';
import type { Box, FormatKey, Item, Look, Recipient } from '../../types';
import { tokenize } from '../personalize';
import { handwritingFont, writtenCount } from '../handwriting';
import { HAND_TO_STROKE, layoutText, loadFont, type StrokeFont, type StrokeFontKey } from './font';
import { cutAway, hatch, type Region } from './fill';
import { readSvg, type Polyline, type Pt } from './svgpath';

export interface PlotJob {
  format: FormatKey;
  look: Look;
  items: Item[];
  recipient: Recipient | null;
  /** Override the stroke font picked from the handwriting style; 'customer' is the customer's own letters. */
  font?: PenFont;
}

export type PenFont = StrokeFontKey | 'customer';

/** The pen font an order uses by default: the customer's letters if they wrote them, else the stand-in. */
export function defaultPenFont(look: Look): PenFont {
  return look.hand === 'own' && writtenCount(look.handwriting) > 0 ? 'customer' : HAND_TO_STROKE[look.hand];
}

/** The plotter holds the paper with magnets at the edges, so the pen keeps this far away (mm). */
export const EDGE_CLEARANCE = 10;

export interface Plot {
  w: number;
  h: number;
  strokes: Polyline[];
  warnings: string[];
}

function fillTokens(text: string, recipient: Recipient | null): string {
  return tokenize(text)
    .map((s) => (s.kind === 'text' ? s.value : s.kind === 'unknown' ? s.raw : recipient ? recipient[s.field] : `{${s.field}}`))
    .join('');
}

/** Turn points around the centre of the box by the item's rotation (degrees, clockwise on paper). */
export function rotateInBox(lines: Polyline[], box: Box): Polyline[] {
  if (!box.rot) return lines;
  const a = (box.rot * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return lines.map((l) => l.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos] as Pt));
}

/**
 * Stretch the SVG's viewBox onto the box (like `preserveAspectRatio="none"`), turn it with the box,
 * and turn it into strokes: outlines and centre lines, with filled areas hatched `penWidth` apart.
 * With `outline`, filled areas are only outlined, white shapes on top included.
 */
function placeSvg(markup: string, box: Box, penWidth: number, outline = false): Polyline[] {
  const { shapes, viewBox } = readSvg(markup, ([, , vw, vh]) => 0.1 / Math.max(box.w / vw, box.h / vh));
  const [vx, vy, vw, vh] = viewBox;
  const sx = box.w / vw;
  const sy = box.h / vh;
  const toPaper = (lines: Polyline[]) => rotateInBox(lines.map((l) => l.map(([x, y]) => [box.x + (x - vx) * sx, box.y + (y - vy) * sy] as Pt)), box);

  const regions: Region[] = [];
  const outlines: { lines: Polyline[]; at: number }[] = [];
  for (const s of shapes) {
    const lines = toPaper(s.lines);
    if (s.fill) regions.push({ lines, evenOdd: s.evenOdd, ink: s.fill === 'ink' });
    if (s.fill === 'ink' || s.stroke === 'ink' || (outline && s.fill === 'paper')) outlines.push({ lines, at: regions.length });
  }
  // White shapes drawn later cover what's below them.
  const strokes = outlines.flatMap((o) => cutAway(o.lines, regions.slice(o.at).filter((r) => !r.ink)));
  return outline ? strokes : [...strokes, ...hatch(regions, penWidth * 0.8, penWidth / 2)];
}

/** Liang–Barsky: keep only the parts of each polyline that lie on the paper. */
function clip(lines: Polyline[], w: number, h: number): { lines: Polyline[]; cut: boolean } {
  const out: Polyline[] = [];
  let cut = false;
  for (const line of lines) {
    let cur: Polyline = [];
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1];
      const [x1, y1] = line[i];
      const dx = x1 - x0;
      const dy = y1 - y0;
      let t0 = 0;
      let t1 = 1;
      let ok = true;
      for (const [p, q] of [
        [-dx, x0],
        [dx, w - x0],
        [-dy, y0],
        [dy, h - y0],
      ]) {
        if (p === 0) {
          if (q < 0) ok = false;
        } else {
          const r = q / p;
          if (p < 0) t0 = Math.max(t0, r);
          else t1 = Math.min(t1, r);
        }
      }
      if (!ok || t0 > 0 || t1 < 1) cut = true;
      if (!ok || t0 > t1) {
        if (cur.length > 1) out.push(cur);
        cur = [];
        continue;
      }
      const a: Pt = [x0 + t0 * dx, y0 + t0 * dy];
      const b: Pt = [x0 + t1 * dx, y0 + t1 * dy];
      if (!cur.length) cur.push(a);
      cur.push(b);
      if (t1 < 1) {
        if (cur.length > 1) out.push(cur);
        cur = [];
      }
    }
    if (cur.length > 1) out.push(cur);
  }
  return { lines: out, cut };
}

/** Drop points closer than `min` mm to the previous one; the pen can't tell them apart. */
function simplify(lines: Polyline[], min = 0.05): Polyline[] {
  return lines
    .map((l) => {
      const out: Polyline = [l[0]];
      for (let i = 1; i < l.length; i++) {
        const p = out[out.length - 1];
        if (Math.hypot(l[i][0] - p[0], l[i][1] - p[1]) >= min || i === l.length - 1) out.push(l[i]);
      }
      return out;
    })
    .filter((l) => l.length > 1 && !(l.length === 2 && Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) < 0.01));
}

/** Greedy nearest-neighbour order (strokes may be drawn backwards) to cut down pen-up travel. */
export function orderStrokes(lines: Polyline[], start: Pt = [0, 0]): Polyline[] {
  const left = lines.slice();
  const out: Polyline[] = [];
  let at = start;
  while (left.length) {
    let best = 0;
    let bestD = Infinity;
    let flip = false;
    for (let i = 0; i < left.length; i++) {
      const l = left[i];
      const a = l[0];
      const b = l[l.length - 1];
      const da = (a[0] - at[0]) ** 2 + (a[1] - at[1]) ** 2;
      const db = (b[0] - at[0]) ** 2 + (b[1] - at[1]) ** 2;
      if (da < bestD) [best, bestD, flip] = [i, da, false];
      if (db < bestD) [best, bestD, flip] = [i, db, true];
    }
    const [l] = left.splice(best, 1);
    const next = flip ? l.slice().reverse() : l;
    out.push(next);
    at = next[next.length - 1];
  }
  return out;
}

export function buildPlot(job: PlotJob): Plot {
  const F = FORMATS[job.format];
  const key = job.font ?? defaultPenFont(job.look);
  const hw = job.look.handwriting;
  const font: StrokeFontKey | StrokeFont = key === 'customer' ? (hw ? handwritingFont(hw, loadFont(HAND_TO_STROKE.own)) : HAND_TO_STROKE.own) : key;
  const factor = HANDS[job.look.hand].factor;
  const penWidth = penOf(job.look.ink).width;
  const warnings: string[] = [];
  const missing = new Set<string>();
  const borrowed = new Set<string>();
  let strokes: Polyline[] = [];

  for (const it of job.items) {
    if (it.kind === 'text') {
      const sizes = F.type;
      const body = (it.size === 'mixed' ? sizes.medium : sizes[it.size]) * factor;
      const raw = it.text.split('\n');
      const leadIdx = it.size === 'mixed' ? raw.findIndex((l) => l.trim() !== '') : -1;
      const paras = raw.map((line, i) => ({ text: fillTokens(line, job.recipient), size: i === leadIdx ? sizes.lead * factor : body }));
      const res = layoutText(font, paras, it, it.align);
      res.missing.forEach((c) => missing.add(c));
      res.borrowed.forEach((c) => borrowed.add(c));
      if (res.clipped) warnings.push(`Some text doesn’t fit its box and is left out: “${it.text.split('\n')[0].slice(0, 30)}…”`);
      strokes.push(...rotateInBox(res.lines, it));
    } else if (it.kind === 'icon') {
      strokes.push(...placeSvg(renderToStaticMarkup(createElement(PaperIcon, { icon: it.icon })), it, penWidth));
    } else if (it.kind === 'svg') {
      strokes.push(...placeSvg(it.markup, it, penWidth, it.outline));
    } else {
      warnings.push(`The picture “${it.name}” is a photo, not lines, so the pen skips it.`);
    }
  }
  if (missing.size) warnings.push(`No pen strokes for these characters, they are left out: ${[...missing].join(' ')}`);
  if (job.look.hand === 'own' && !writtenCount(hw)) warnings.push('The customer hasn’t written their letters yet; the pen uses the stand-in font.');
  if (borrowed.size) warnings.push(`The customer hasn’t written these letters, so the stand-in font fills in: ${[...borrowed].join(' ')}`);

  const clipped = clip(strokes, F.w, F.h);
  strokes = clipped.lines;
  if (clipped.cut) warnings.push('Parts of the design reach past the paper edge and are cut off.');
  const pts = strokes.flat();
  if (pts.length) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const gaps: [string, number][] = [
      ['left', Math.min(...xs)],
      ['right', F.w - Math.max(...xs)],
      ['top', Math.min(...ys)],
      ['bottom', F.h - Math.max(...ys)],
    ];
    const near = gaps.filter(([, g]) => g < EDGE_CLEARANCE - 0.05);
    if (near.length)
      warnings.push(
        `The design comes closer than ${EDGE_CLEARANCE} mm to the paper edge (${near.map(([side, g]) => `${side} ${Math.max(0, g).toFixed(1)} mm`).join(', ')}). Move the magnets out of the way or the pen may hit them.`,
      );
  }
  strokes = orderStrokes(simplify(strokes));
  return { w: F.w, h: F.h, strokes, warnings };
}

export function plotStats(strokes: Polyline[]) {
  let draw = 0;
  let travel = 0;
  let at: Pt = [0, 0];
  for (const l of strokes) {
    travel += Math.hypot(l[0][0] - at[0], l[0][1] - at[1]);
    for (let i = 1; i < l.length; i++) draw += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
    at = l[l.length - 1];
  }
  return { draw, travel, lifts: strokes.length };
}
