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

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}

export const applyMatrix = (m: Matrix, [x, y]: Pt): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** How much a matrix scales lengths (geometric mean of both axes). */
export const matrixScale = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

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
    } else if (fn === 'skewX') n = [1, 0, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (fn === 'skewY') n = [1, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = multiply(m, n);
  }
  return m;
}

const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0) || 0;

function ellipseD(cx: number, cy: number, rx: number, ry: number) {
  if (rx <= 0 || ry <= 0) return '';
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
}

/** Path data for any SVG shape element, or null if the element isn't a shape. */
function shapeD(el: Element, tag: string): string | null {
  switch (tag) {
    case 'path':
      return el.getAttribute('d') ?? '';
    case 'circle':
      return ellipseD(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), num(el, 'r'));
    case 'ellipse':
      return ellipseD(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry'));
    case 'line':
      return `M${num(el, 'x1')} ${num(el, 'y1')}L${num(el, 'x2')} ${num(el, 'y2')}`;
    case 'rect': {
      const x = num(el, 'x');
      const y = num(el, 'y');
      const w = num(el, 'width');
      const h = num(el, 'height');
      if (w <= 0 || h <= 0) return '';
      let rx = el.hasAttribute('rx') ? num(el, 'rx') : num(el, 'ry');
      let ry = el.hasAttribute('ry') ? num(el, 'ry') : rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      return rx > 0 || ry > 0
        ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    }
    case 'polyline':
    case 'polygon': {
      const v = (el.getAttribute('points')?.match(NUM_RE) ?? []).map(Number);
      if (v.length < 4) return '';
      const pts: string[] = [];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push(`${v[i]} ${v[i + 1]}`);
      return `M${pts.join('L')}${tag === 'polygon' ? 'Z' : ''}`;
    }
  }
  return null;
}

/** Ink where the pen draws, paper where the shape is white (or nearly) and leaves the paper blank. */
export type Paint = 'ink' | 'paper' | null;

type Style = Record<string, string>;
const STYLE_PROPS = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'color', 'display', 'visibility', 'opacity', 'fill-opacity', 'stroke-opacity'];

function decls(s: string): Style {
  const out: Style = {};
  for (const part of s.split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).replace(/!important/i, '').trim();
  }
  return out;
}

/** Simple `.class { … }` rules from <style> elements, as design tools export them. */
function classRules(svg: Element): Map<string, Style> {
  const rules = new Map<string, Style>();
  for (const st of Array.from(svg.getElementsByTagName('style'))) {
    const css = (st.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const d = decls(body);
      for (const s of sel.split(',')) {
        const m = s.trim().match(/^\.([\w-]+)$/);
        if (m) rules.set(m[1], { ...rules.get(m[1]), ...d });
      }
    }
  }
  return rules;
}

/** Presentation attributes, then class rules, then the style attribute (later wins). */
function ownStyle(el: Element, rules: Map<string, Style>): Style {
  const out: Style = {};
  for (const p of STYLE_PROPS) {
    const v = el.getAttribute(p);
    if (v != null) out[p] = v.trim();
  }
  for (const c of (el.getAttribute('class') ?? '').split(/\s+/)) if (c && rules.has(c)) Object.assign(out, rules.get(c));
  Object.assign(out, decls(el.getAttribute('style') ?? ''));
  return out;
}

let colorCtx: CanvasRenderingContext2D | null | undefined;

/** Classify a CSS paint value. White and near-white count as paper, any other colour as ink. */
export function paintOf(value: string | undefined, color?: string): Paint {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === 'none' || v === 'transparent') return null;
  if (v === 'currentcolor') return color && color.trim().toLowerCase() !== 'currentcolor' ? paintOf(color) : 'ink';
  if (v.startsWith('url(')) return 'ink';
  colorCtx ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!colorCtx) return 'ink';
  // The canvas normalises any CSS colour to #rrggbb or rgba(); an unknown value leaves the sentinel.
  colorCtx.fillStyle = '#010203';
  colorCtx.fillStyle = v;
  const c = String(colorCtx.fillStyle);
  if (c === '#010203') return 'ink';
  let rgb: number[];
  let alpha = 1;
  if (c.startsWith('#')) rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  else {
    const n = (c.match(NUM_RE) ?? []).map(Number);
    rgb = n.slice(0, 3);
    alpha = n[3] ?? 1;
  }
  if (alpha < 0.05) return null;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.85 ? 'paper' : 'ink';
}

export type ViewBox = [number, number, number, number];

/** One painted shape of an SVG document, in paint order. */
export interface SvgShape {
  tag: string;
  /** Path data in the element's own coordinates (circles, rects, … converted to paths). */
  d: string;
  /** Element to viewBox transform. */
  m: Matrix;
  /** The outline as polylines, in viewBox units. */
  lines: Polyline[];
  fill: Paint;
  stroke: Paint;
  /** Stroke width in viewBox units. */
  strokeWidth: number;
  evenOdd: boolean;
}

const SKIP_TAGS = new Set(['defs', 'clippath', 'mask', 'title', 'desc', 'metadata', 'style', 'script', 'symbol', 'pattern', 'lineargradient', 'radialgradient', 'filter', 'marker']);
/** Elements the pen can't follow; reported so the customer knows why something is missing. */
const UNSUPPORTED_TAGS = new Set(['text', 'image', 'use', 'foreignobject']);

/**
 * Every painted shape of an SVG document with its fill and stroke, in viewBox units.
 * Follows transforms, inherited styles, simple class rules and hidden elements.
 * `step` is the flattening tolerance in viewBox units, or a function of the viewBox.
 */
export function readSvg(markup: string, step: number | ((vb: ViewBox) => number) = DEFAULT_STEP): { viewBox: ViewBox; shapes: SvgShape[]; unsupported: string[] } {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.tagName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) return { viewBox: [0, 0, 24, 24], shapes: [], unsupported: ['invalid'] };
  const vb = (svg.getAttribute('viewBox')?.match(NUM_RE) ?? []).map(Number);
  const viewBox: ViewBox = vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? (vb as ViewBox) : [0, 0, num(svg, 'width') || 24, num(svg, 'height') || 24];
  const tol = typeof step === 'function' ? step(viewBox) : step;
  const rules = classRules(svg);
  const shapes: SvgShape[] = [];
  const unsupported = new Set<string>();

  const walk = (el: Element, m: Matrix, inherited: Style) => {
    const tag = el.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    if (UNSUPPORTED_TAGS.has(tag)) {
      unsupported.add(tag);
      return;
    }
    const own = ownStyle(el, rules);
    if (own.display === 'none' || (own.opacity !== undefined && parseFloat(own.opacity) === 0)) return;
    const st: Style = { ...inherited, ...own };
    if (st.visibility === 'hidden' || st.visibility === 'collapse') return;
    const mm = multiply(m, parseTransform(el.getAttribute('transform')));
    const d = shapeD(el, tag);
    if (d) {
      const fill = tag === 'line' || parseFloat(st['fill-opacity'] ?? '1') === 0 ? null : paintOf(st.fill ?? 'black', st.color);
      const stroke = parseFloat(st['stroke-opacity'] ?? '1') === 0 ? null : paintOf(st.stroke, st.color);
      if (fill || stroke) {
        const k = matrixScale(mm);
        const lines = flattenPath(d, tol / k).map((l) => l.map((p) => applyMatrix(mm, p)));
        if (lines.length) shapes.push({ tag, d, m: mm, lines, fill, stroke, strokeWidth: (parseFloat(st['stroke-width'] ?? '1') || 1) * k, evenOdd: st['fill-rule'] === 'evenodd' });
      }
    }
    for (const child of Array.from(el.children)) walk(child, mm, st);
  };
  walk(svg, IDENTITY, {});
  return { viewBox, shapes, unsupported: [...unsupported] };
}
