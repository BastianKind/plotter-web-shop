// Fills shapes with pen strokes: the pen can only draw lines, so a solid area becomes close parallel lines.
import type { Polyline, Pt } from './svgpath';

/** A closed region in paper mm. `ink` regions are filled; `paper` regions (white in the SVG) erase what lies below them. */
export interface Region {
  lines: Polyline[];
  evenOdd: boolean;
  ink: boolean;
}

type Span = [number, number];

/** Where the horizontal line at `y` is inside the region, as sorted [x0, x1] spans. */
function spansAt(r: Region, y: number): Span[] {
  const hits: [number, number][] = [];
  for (const l of r.lines) {
    const n = l.length;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = l[i];
      const [x1, y1] = l[(i + 1) % n];
      if (y0 <= y === y1 <= y) continue;
      hits.push([x0 + ((y - y0) * (x1 - x0)) / (y1 - y0), y1 > y0 ? 1 : -1]);
    }
  }
  hits.sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  let wind = 0;
  for (let i = 0; i < hits.length; i++) {
    const before = wind;
    wind = r.evenOdd ? wind ^ 1 : wind + hits[i][1];
    if (before === 0 && wind !== 0) out.push([hits[i][0], hits[i][0]]);
    else if (before !== 0 && wind === 0) out[out.length - 1][1] = hits[i][0];
  }
  return out;
}

function union(a: Span[], b: Span[]): Span[] {
  const all = [...a, ...b].sort((p, q) => p[0] - q[0]);
  const out: Span[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

function subtract(a: Span[], b: Span[]): Span[] {
  let out = a;
  for (const [c0, c1] of b) {
    const next: Span[] = [];
    for (const [s0, s1] of out) {
      if (c1 <= s0 || c0 >= s1) next.push([s0, s1]);
      else {
        if (c0 > s0) next.push([s0, c0]);
        if (c1 < s1) next.push([c1, s1]);
      }
    }
    out = next;
  }
  return out;
}

/**
 * Horizontal hatch lines `spacing` mm apart over the ink regions, painted in order (later paper
 * regions cut holes). Each line stops `inset` mm short of the edge so the pen doesn't bleed past the outline.
 */
export function hatch(regions: Region[], spacing: number, inset: number): Polyline[] {
  const ink = regions.filter((r) => r.ink);
  if (!ink.length) return [];
  const ys = ink.flatMap((r) => r.lines.flat().map((p) => p[1]));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const out: Polyline[] = [];
  for (let y = top + spacing / 2; y < bottom; y += spacing) {
    let spans: Span[] = [];
    for (const r of regions) spans = r.ink ? union(spans, spansAt(r, y)) : subtract(spans, spansAt(r, y));
    for (const [x0, x1] of spans) if (x1 - x0 > 2 * inset + 0.05) out.push([[x0 + inset, y], [x1 - inset, y]]);
  }
  return out;
}

function inside(r: Region, [px, py]: Pt): boolean {
  let wind = 0;
  for (const l of r.lines) {
    const n = l.length;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = l[i];
      const [x1, y1] = l[(i + 1) % n];
      if (y0 <= py === y1 <= py) continue;
      if (x0 + ((py - y0) * (x1 - x0)) / (y1 - y0) > px) wind += r.evenOdd ? 1 : y1 > y0 ? 1 : -1;
    }
  }
  return r.evenOdd ? wind % 2 === 1 : wind !== 0;
}

/** Drop the parts of the lines that lie inside any of the given (paper) regions. */
export function cutAway(lines: Polyline[], holes: Region[]): Polyline[] {
  if (!holes.length) return lines;
  const out: Polyline[] = [];
  for (const l of lines) {
    let cur: Polyline = [];
    for (let i = 1; i < l.length; i++) {
      const mid: Pt = [(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2];
      if (holes.some((h) => inside(h, mid))) {
        if (cur.length > 1) out.push(cur);
        cur = [];
      } else {
        if (!cur.length) cur.push(l[i - 1]);
        cur.push(l[i]);
      }
    }
    if (cur.length > 1) out.push(cur);
  }
  return out;
}
