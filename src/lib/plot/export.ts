// File exports for a Bambu Lab A1 with a pen holder on the toolhead. Set up for the rigid
// screw-in "pen plotter v1" holder (https://makerworld.com/en/models/3023537) with a Stabilo pen:
//  - The pen tip sits a fixed distance below the nozzle (measured: 2.6 mm). There is no spring, so
//    pen down = that depth + paper thickness − a small press, pen up = depth + paper + a lift.
//  - The nozzle probes the bed while homing; a pen sticking out below it would hit first. So the
//    G-code homes, then pauses so the pen can be fitted, then draws.
//  - Press depth differs per pen and paper: toPressTest draws lines at increasing press to pick one.
//  - The STL export suits spring-loaded holders sliced with a profile (e.g. TeQiller's A1 Plotter
//    Module); with a rigid holder the slicer's 0.2 mm first layer would drive the pen into the bed.
import { FORMATS } from '../../data/catalog';
import type { FormatKey } from '../../types';
import { plotStats, type Plot } from './plot';
import type { Polyline } from './svgpath';

/** A1 build plate. */
export const BED = { w: 256, h: 256 };

export interface PaperPlacement {
  /** Where the paper's front-left corner lies on the bed (bed coordinates, mm). */
  x: number;
  y: number;
  /** Sheet thickness, mm (80 g/m² paper ≈ 0.1, business card stock ≈ 0.35). */
  thickness: number;
}

export interface MachineSettings {
  paper: Record<FormatKey, PaperPlacement>;
  /** Nozzle position minus pen tip position, mm. */
  penOffsetX: number;
  penOffsetY: number;
  /** How far the pen tip sits below the nozzle, mm. */
  penDepth: number;
  /** How far the nozzle goes below "tip just touches the paper" while drawing, mm. */
  press: number;
  /** How far the tip clears the paper while travelling, mm. */
  lift: number;
  /** mm/s */
  drawSpeed: number;
  travelSpeed: number;
  zSpeed: number;
  /** Pause after homing so the pen can be fitted (it would hit the bed while the nozzle probes). */
  pauseToLowerPen: boolean;
  /** Also draw a frame inside the paper edges, to check the alignment and measure the pen offset. */
  outline: boolean;
  /** STL ribbon width and height, mm. */
  stlWidth: number;
  stlHeight: number;
}

/**
 * The paper jig (hardware/paper-jig): fences FENCE mm in from the plate's left and front edges;
 * A4 hangs A4_OVERHANG mm over the front edge, against the A4 front stop.
 * Keep in sync with FENCE and A4_OVERHANG in hardware/paper-jig/make-jig.mjs.
 * Bed coordinates assume the plate edges at X0/Y0; any difference is measured once with the
 * outline and goes into the pen offset.
 */
export const JIG = { fence: 23, a4Overhang: 20.5 };

export const DEFAULT_SETTINGS: MachineSettings = {
  paper: {
    a4: { x: JIG.fence, y: -JIG.a4Overhang, thickness: 0.1 },
    a5: { x: JIG.fence, y: JIG.fence, thickness: 0.1 },
    card: { x: JIG.fence, y: JIG.fence, thickness: 0.35 },
  },
  penOffsetX: 0,
  penOffsetY: 0,
  penDepth: 2.6,
  press: 0.3,
  lift: 2,
  // Felt-tip pens like Stabilo get thin, broken lines when they move fast.
  drawSpeed: 30,
  travelSpeed: 150,
  zSpeed: 20,
  pauseToLowerPen: true,
  outline: false,
  stlWidth: 0.45,
  stlHeight: 0.2,
};

/** Nozzle Z heights for drawing and travelling on this paper. */
export function penHeights(s: MachineSettings, format: FormatKey) {
  const touch = s.penDepth + s.paper[format].thickness;
  return { down: Math.max(0, touch - s.press), up: touch + s.lift, touch };
}

/** Clear height for moves to and from the pause position. */
const safeZ = (s: MachineSettings) => Math.max(10, s.penDepth + s.lift + 5);

function round(n: number, d = 3) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
const fmt = (n: number) => round(n).toString();

export interface Sheet {
  plot: Plot;
  label: string;
}

/** Paper mm (y down from the top edge) → nozzle position on the bed. */
function toNozzle(s: MachineSettings, format: FormatKey) {
  const F = FORMATS[format];
  const p = s.paper[format];
  return ([x, y]: [number, number]): [number, number] => [p.x + x + s.penOffsetX, p.y + (F.h - y) + s.penOffsetY];
}

/** Alignment frame OUTLINE_INSET mm inside the paper edges: measure the gap on each side. */
export const OUTLINE_INSET = 10;

function outline(w: number, h: number): Polyline {
  const i = OUTLINE_INSET;
  return [
    [i, i],
    [w - i, i],
    [w - i, h - i],
    [i, h - i],
    [i, i],
  ];
}

function sheetStrokes(sheet: Sheet, s: MachineSettings): Polyline[] {
  return s.outline ? [outline(sheet.plot.w, sheet.plot.h), ...sheet.plot.strokes] : sheet.plot.strokes;
}

export function estimateSeconds(strokes: Polyline[], s: MachineSettings) {
  const st = plotStats(strokes);
  return st.draw / s.drawSpeed + st.travel / s.travelSpeed + (st.lifts * 2 * (s.lift + s.press)) / s.zSpeed;
}

/** Same estimate for one stroke, travelling from `from`. Sums to estimateSeconds over a sheet. */
function strokeSeconds(from: [number, number], line: Polyline, s: MachineSettings) {
  let draw = 0;
  for (let i = 1; i < line.length; i++) draw += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  const travel = Math.hypot(line[0][0] - from[0], line[0][1] - from[1]);
  return draw / s.drawSpeed + travel / s.travelSpeed + (2 * (s.lift + s.press)) / s.zSpeed;
}

/** Nozzle moves that leave the A1's 256 × 256 mm plate. */
export function outOfBed(format: FormatKey, sheets: Sheet[], s: MachineSettings): boolean {
  const to = toNozzle(s, format);
  return sheets.some((sh) => sheetStrokes(sh, s).some((l) => l.some((p) => {
    const [x, y] = to(p);
    return x < 0 || x > BED.w || y < 0 || y > BED.h;
  })));
}

interface Job {
  label: string;
  strokes: Polyline[];
  /** Nozzle Z while drawing each stroke. */
  zDown: number[];
}

function buildGcode(format: FormatKey, jobs: Job[], s: MachineSettings, title: string): string {
  const to = toNozzle(s, format);
  const F = FORMATS[format];
  const fDraw = Math.round(s.drawSpeed * 60);
  const fTravel = Math.round(s.travelSpeed * 60);
  const fZ = Math.round(s.zSpeed * 60);
  const total = jobs.reduce((a, j) => a + estimateSeconds(j.strokes, s), 0);
  const p = s.paper[format];
  const z = penHeights(s, format);
  const high = safeZ(s);
  const g: string[] = [];
  const push = (...l: string[]) => g.push(...l);

  push(
    `; ${title}`,
    `; Generated by the plotter web shop admin for a Bambu Lab A1 with a pen holder on the toolhead.`,
    `; Paper: ${F.label} ${F.w} x ${F.h} mm (${fmt(p.thickness)} mm thick), front-left corner at bed X${fmt(p.x)} Y${fmt(p.y)}`,
    `; Pen tip ${fmt(s.penDepth)} mm below the nozzle | touches paper at Z${fmt(z.touch)} | pen down Z${fmt(z.down)} (press ${fmt(s.press)}) | pen up Z${fmt(z.up)}`,
    `; Pen offset (nozzle - pen): X${fmt(s.penOffsetX)} Y${fmt(s.penOffsetY)}`,
    `; Speeds: draw ${s.drawSpeed} mm/s, travel ${s.travelSpeed} mm/s, Z ${s.zSpeed} mm/s`,
    `; Sheets: ${jobs.length} | estimated ${Math.ceil(total / 60)} min`,
    `; No heating, no extrusion.${s.pauseToLowerPen ? ' Start WITHOUT the pen fitted: the nozzle probes the bed while homing.' : ''}`,
    '',
    '; ===== start =====',
    'M73 P0 R' + Math.ceil(total / 60),
    'G392 S0 ; clog detection off (nothing is extruded)',
    'M104 S0 ; nozzle stays cold',
    'M140 S0 ; bed stays cold',
    'M106 S0',
    'M106 P2 S0',
    'M106 P3 S0',
    'M960 S5 P1 ; logo lamp on',
    'M204 S6000',
    'M220 S100',
    'M221 S100',
    'G90 ; absolute XYZ',
    'M83 ; relative E (never used)',
    'G28 ; home all axes - no pen below the nozzle now',
    `G1 Z${fmt(high)} F${fZ}`,
  );
  if (s.pauseToLowerPen) {
    push(
      `G1 X${fmt(BED.w / 2)} Y${fmt(BED.h - 20)} F${fTravel} ; bring the bed forward`,
      'M400',
      `; >>> PAUSED: fit the pen (tip ${fmt(s.penDepth)} mm below the nozzle), check the paper, then press Resume.`,
      'M400 U1',
    );
  }

  let done = 0;
  let lastPct = 0;
  jobs.forEach((job, si) => {
    let prev: [number, number] = [0, 0];
    push('', `; ===== sheet ${si + 1} of ${jobs.length}: ${job.label} =====`);
    if (si > 0) {
      push(
        `G1 Z${fmt(high)} F${fZ}`,
        `G1 X${fmt(BED.w / 2)} Y${fmt(BED.h - 20)} F${fTravel}`,
        'M400',
        `; >>> PAUSED: put in a fresh sheet (${job.label}) at the same spot, then press Resume.`,
        'M400 U1',
      );
    }
    push(`G1 Z${fmt(z.up)} F${fZ}`);
    job.strokes.forEach((line, li) => {
      const [x0, y0] = to(line[0]);
      push(`G0 X${fmt(x0)} Y${fmt(y0)} F${fTravel}`, `G1 Z${fmt(job.zDown[li])} F${fZ}`);
      let first = true;
      for (const pt of line.slice(1)) {
        const [x, y] = to(pt);
        push(`G1 X${fmt(x)} Y${fmt(y)}${first ? ` F${fDraw}` : ''}`);
        first = false;
      }
      push(`G1 Z${fmt(z.up)} F${fZ}`);
      done += strokeSeconds(prev, line, s);
      prev = line[line.length - 1];
      const pct = Math.min(99, Math.floor((done / total) * 100));
      if (pct > lastPct) {
        push(`M73 P${pct} R${Math.max(0, Math.ceil((total - done) / 60))}`);
        lastPct = pct;
      }
    });
  });

  push(
    '',
    '; ===== end =====',
    `G1 Z${fmt(high + 10)} F${fZ}`,
    `G1 X${fmt(BED.w / 2)} Y${fmt(BED.h - 10)} F${fTravel} ; present the paper`,
    'M400',
    'M73 P100 R0',
    '; done - take the pen out (or cap it) before the next job homes',
    '',
  );
  return g.join('\n');
}

export function toGcode(format: FormatKey, sheets: Sheet[], s: MachineSettings, title: string): string {
  const down = penHeights(s, format).down;
  return buildGcode(
    format,
    sheets.map((sh) => {
      const strokes = sheetStrokes(sh, s);
      return { label: sh.label, strokes, zDown: strokes.map(() => down) };
    }),
    s,
    title,
  );
}

/** Press depths the pen-height test tries, mm past "tip just touches the paper". */
export const PRESS_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5];

/**
 * Pen-height test: one 40 mm line per press depth, top to bottom, near the paper's top-left.
 * Each line has as many short ticks after it as its number (1 tick = press 0.0, 6 ticks = 0.5).
 */
export function toPressTest(format: FormatKey, s: MachineSettings): string {
  const F = FORMATS[format];
  const m = Math.min(10, F.w * 0.08);
  const gap = Math.min(7, (F.h - 2 * m) / PRESS_STEPS.length);
  const len = Math.min(40, F.w - 2 * m - 20);
  const touch = penHeights(s, format).touch;
  const strokes: Polyline[] = [];
  const zDown: number[] = [];
  PRESS_STEPS.forEach((press, i) => {
    const y = m + i * gap;
    const zd = Math.max(0, touch - press);
    strokes.push([
      [m, y],
      [m + len, y],
    ]);
    zDown.push(zd);
    for (let t = 0; t <= i; t++) {
      const x = m + len + 3 + t * 1.5;
      strokes.push([
        [x, y - 1],
        [x, y + 1],
      ]);
      zDown.push(zd);
    }
  });
  const job: Job = { label: 'pen-height test', strokes, zDown };
  return buildGcode(format, [job], s, `Pen-height test on ${F.label}: lines at press ${PRESS_STEPS.join(', ')} mm (top to bottom)`);
}

/**
 * Binary STL: every stroke segment becomes a thin box (one 0.2 mm layer), so a slicer with the
 * "A1 Plotter Writing Settings" profile traces the lines. Coordinates: paper mm, origin at the
 * paper's front-left corner, Y up.
 */
export function toStl(plot: Plot, s: MachineSettings): ArrayBuffer {
  const half = s.stlWidth / 2;
  const tris: number[][] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([...a, ...b, ...c], [...a, ...c, ...d]);
  };
  for (const l of plot.strokes) {
    for (let i = 1; i < l.length; i++) {
      const x0 = l[i - 1][0];
      const y0 = plot.h - l[i - 1][1];
      const x1 = l[i][0];
      const y1 = plot.h - l[i][1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-6) continue;
      const ux = (x1 - x0) / len;
      const uy = (y1 - y0) / len;
      // Extend each end by half the width so joints overlap without gaps.
      const ax = x0 - ux * half;
      const ay = y0 - uy * half;
      const bx = x1 + ux * half;
      const by = y1 + uy * half;
      const nx = -uy * half;
      const ny = ux * half;
      const z0 = 0;
      const z1 = s.stlHeight;
      const p = [
        [ax + nx, ay + ny],
        [bx + nx, by + ny],
        [bx - nx, by - ny],
        [ax - nx, ay - ny],
      ];
      const lo = p.map(([x, y]) => [x, y, z0]);
      const hi = p.map(([x, y]) => [x, y, z1]);
      // p runs clockwise seen from above; faces wind counter-clockwise seen from outside.
      quad(lo[0], lo[1], lo[2], lo[3]); // bottom, facing down
      quad(hi[0], hi[3], hi[2], hi[1]); // top
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        quad(lo[k], hi[k], hi[n], lo[n]);
      }
    }
  }
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  const header = 'plotter web shop - pen strokes, slice with A1 Plotter Writing Settings';
  for (let i = 0; i < Math.min(80, header.length); i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const t of tris) {
    const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2];
    const vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    for (const c of [nx, ny, nz]) {
      dv.setFloat32(o, c / nl, true);
      o += 4;
    }
    for (let k = 0; k < 9; k++) {
      dv.setFloat32(o, t[k], true);
      o += 4;
    }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}

/** Where to put the STL in Bambu Studio: bounding-box centre on the bed, including the pen offset. */
export function stlPlacement(format: FormatKey, plot: Plot, s: MachineSettings) {
  const pts = plot.strokes.flat();
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const to = toNozzle(s, format);
  const [cx, cy] = to([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
  return { x: round(cx, 1), y: round(cy, 1) };
}

export function toSvg(plot: Plot, color = '#2b2d33', strokeWidth = 0.4): string {
  const d = plot.strokes.map((l) => 'M' + l.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L')).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${plot.w}mm" height="${plot.h}mm" viewBox="0 0 ${plot.w} ${plot.h}">
  <path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
}

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
