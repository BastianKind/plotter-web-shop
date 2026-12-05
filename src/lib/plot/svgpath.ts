// Turns SVG geometry into polylines a pen can follow.

export type Pt = [number, number];
export type Polyline = Pt[];

/** Max distance between two points on a flattened curve, in the units of the input. */
const DEFAULT_STEP = 0.5;

const NUM_RE = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const CMD_RE = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;

function curveSteps(len: number, step: number) {
  return Math.max(2, Math.min(200, Math.ceil(len / step)));
}

function cubic(out: Polyline, p0: Pt, p1: Pt, p2: Pt, p3: Pt, step: number) {
  const est = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const n = curveSteps(est, step);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
}

function quad(out: Polyline, p0: Pt, p1: Pt, p2: Pt, step: number) {
  const est = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const n = curveSteps(est, step);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
}

/** SVG elliptical arc (endpoint form), see SVG 1.1 appendix F.6. */
function arc(out: Polyline, p0: Pt, rx: number, ry: number, rotDeg: number, large: boolean, sweep: boolean, p: Pt, step: number) {
  if (rx === 0 || ry === 0) {
    out.push(p);
    return;
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (p0[0] - p[0]) / 2;
  const dy = (p0[1] - p[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let k = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) k = -k;
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (p0[1] + p[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = curveSteps(Math.abs(dt) * Math.max(rx, ry), step);
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    out.push(i === n ? p : [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy]);
  }
}

/** Flatten an SVG path `d` attribute into polylines (one per subpath). */
export function flattenPath(d: string, step = DEFAULT_STEP): Polyline[] {
  const lines: Polyline[] = [];
  let cur: Polyline = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // Reflection points for S/T.
  let lastC: Pt | null = null;
  let lastQ: Pt | null = null;

  const flush = () => {
    if (cur.length > 1) lines.push(cur);
    cur = [];
  };

  for (const m of d.matchAll(CMD_RE)) {
    const cmd = m[1];
    const nums = (m[2].match(NUM_RE) ?? []).map(Number);
    // Arc flags may be written without separators ("a1 1 0 011 1"); re-tokenise them.
    const args = cmd === 'a' || cmd === 'A' ? arcArgs(m[2]) : nums;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    let i = 0;
    const take = (n: number) => {
      const out = args.slice(i, i + n);
      i += n;
      return out;
    };
    if (C === 'Z') {
      if (cur.length) cur.push([sx, sy]);
      flush();
      x = sx;
      y = sy;
      lastC = lastQ = null;
      continue;
    }
    do {
      const ox = rel ? x : 0;
      const oy = rel ? y : 0;
      let nextC: Pt | null = null;
      let nextQ: Pt | null = null;
      switch (C) {
        case 'M': {
          const [a, b] = take(2);
          flush();
          x = a + ox;
          y = b + oy;
          sx = x;
          sy = y;
          cur = [[x, y]];
          // Further pairs after M are line-tos.
          while (i + 1 < args.length) {
            const [c, e] = take(2);
            x = c + (rel ? x : 0);
            y = e + (rel ? y : 0);
            cur.push([x, y]);
          }
          break;
        }
        case 'L': {
          const [a, b] = take(2);
          if (!cur.length) cur = [[x, y]];
          x = a + ox;
          y = b + oy;
          cur.push([x, y]);
          break;
        }
        case 'H': {
          const [a] = take(1);
          if (!cur.length) cur = [[x, y]];
          x = a + ox;
          cur.push([x, y]);
          break;
        }
        case 'V': {
          const [a] = take(1);
          if (!cur.length) cur = [[x, y]];
          y = a + oy;
          cur.push([x, y]);
          break;
        }
        case 'C':
        case 'S': {
          let c1: Pt;
          let rest: number[];
          if (C === 'C') {
            const v = take(6);
            c1 = [v[0] + ox, v[1] + oy];
            rest = v.slice(2);
          } else {
            const v = take(4);
            c1 = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
            rest = v;
          }
          const c2: Pt = [rest[0] + ox, rest[1] + oy];
          const p: Pt = [rest[2] + ox, rest[3] + oy];
          if (!cur.length) cur = [[x, y]];
          cubic(cur, [x, y], c1, c2, p, step);
          [x, y] = p;
          nextC = c2;
          break;
        }
        case 'Q':
        case 'T': {
          let c1: Pt;
          let p: Pt;
          if (C === 'Q') {
            const v = take(4);
            c1 = [v[0] + ox, v[1] + oy];
            p = [v[2] + ox, v[3] + oy];
          } else {
            const v = take(2);
            c1 = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
            p = [v[0] + ox, v[1] + oy];
          }
          if (!cur.length) cur = [[x, y]];
          quad(cur, [x, y], c1, p, step);
          [x, y] = p;
          nextQ = c1;
          break;
        }
        case 'A': {
          const v = take(7);
          const p: Pt = [v[5] + ox, v[6] + oy];
          if (!cur.length) cur = [[x, y]];
          arc(cur, [x, y], v[0], v[1], v[2], v[3] !== 0, v[4] !== 0, p, step);
          [x, y] = p;
          break;
        }
      }
      lastC = nextC;
      lastQ = nextQ;
    } while (i < args.length && C !== 'M');
  }
  flush();
  return lines.filter((l) => l.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b)));
}

/** Arc arguments: rx ry rot large-flag sweep-flag x y, where flags are single 0/1 characters. */
function arcArgs(s: string): number[] {
  const out: number[] = [];
  let rest = s;
  while (rest.trim()) {
    const slot = out.length % 7;
    if (slot === 3 || slot === 4) {
      const m = rest.match(/^[\s,]*([01])/);
      if (!m) break;
      out.push(Number(m[1]));
      rest = rest.slice(m[0].length);
    } else {
      const m = rest.match(/^[\s,]*([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/);
      if (!m) break;
      out.push(Number(m[1]));
      rest = rest.slice(m[0].length);
    }
  }
  return out;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, step: number): Polyline {
  const n = curveSteps(2 * Math.PI * Math.max(rx, ry), step);
  const out: Polyline = [];
  for (let i = 0; i <= n; i++) {
    const t = (2 * Math.PI * i) / n;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}

function parseTransform(t: string | null): Matrix {
  let m = IDENTITY;
  if (!t) return m;
  for (const [, fn, raw] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = (raw.match(NUM_RE) ?? []).map(Number);
    let n: Matrix = IDENTITY;
    if (fn === 'matrix' && v.length === 6) n = v as Matrix;
    else if (fn === 'translate') n = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (fn === 'scale') n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (fn === 'rotate') {
      const a = ((v[0] ?? 0) * Math.PI) / 180;
      const r: Matrix = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
      n = v.length === 3 ? multiply(multiply([1, 0, 0, 1, v[1], v[2]], r), [1, 0, 0, 1, -v[1], -v[2]]) : r;
    }
    m = multiply(m, n);
  }
  return m;
}

const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0) || 0;

/**
 * All stroked geometry in an SVG document as polylines, in viewBox units.
 * Elements inside <defs>/<clipPath> are skipped; transforms are applied.
 */
export function svgToPolylines(markup: string, step = DEFAULT_STEP): { lines: Polyline[]; viewBox: [number, number, number, number] } {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = doc.documentElement;
  const vb = (svg.getAttribute('viewBox')?.match(NUM_RE) ?? []).map(Number);
  const viewBox: [number, number, number, number] = vb.length === 4 ? (vb as [number, number, number, number]) : [0, 0, num(svg, 'width') || 24, num(svg, 'height') || 24];
  const lines: Polyline[] = [];

  const walk = (el: Element, m: Matrix) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'title' || tag === 'desc') return;
    const mm = multiply(m, parseTransform(el.getAttribute('transform')));
    let own: Polyline[] = [];
    switch (tag) {
      case 'path':
        own = flattenPath(el.getAttribute('d') ?? '', step);
        break;
      case 'circle':
        own = [ellipse(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), num(el, 'r'), step)];
        break;
      case 'ellipse':
        own = [ellipse(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry'), step)];
        break;
      case 'line':
        own = [
          [
            [num(el, 'x1'), num(el, 'y1')],
            [num(el, 'x2'), num(el, 'y2')],
          ],
        ];
        break;
      case 'rect': {
        const x = num(el, 'x');
        const y = num(el, 'y');
        const w = num(el, 'width');
        const h = num(el, 'height');
        let rx = el.hasAttribute('rx') ? num(el, 'rx') : num(el, 'ry');
        let ry = el.hasAttribute('ry') ? num(el, 'ry') : rx;
        rx = Math.min(rx, w / 2);
        ry = Math.min(ry, h / 2);
        own =
          rx > 0 || ry > 0
            ? flattenPath(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`, step)
            : [
                [
                  [x, y],
                  [x + w, y],
                  [x + w, y + h],
                  [x, y + h],
                  [x, y],
                ],
              ];
        break;
      }
      case 'polyline':
      case 'polygon': {
        const v = (el.getAttribute('points')?.match(NUM_RE) ?? []).map(Number);
        const pts: Polyline = [];
        for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
        if (tag === 'polygon' && pts.length) pts.push(pts[0]);
        own = [pts];
        break;
      }
    }
    for (const l of own) if (l.length > 1) lines.push(l.map(([x, y]) => [mm[0] * x + mm[2] * y + mm[4], mm[1] * x + mm[3] * y + mm[5]] as Pt));
    for (const child of Array.from(el.children)) walk(child, mm);
  };
  walk(svg, IDENTITY);
  return { lines, viewBox };
}
