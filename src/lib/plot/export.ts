// File exports for a Bambu Lab A1 with a pen holder on the toolhead. Set up for the spring-loaded
// pen holder v4 (plotter-p3/pen-holder/v4: v1 backplate, zigzag spring, park pin):
//  - The pen tip sits a fixed distance below the nozzle (4 mm: fitted with the nozzle at Z4 and the
//    tip resting on the plate). The spring gives ~20 mm of travel, so
//    pen down = that depth + paper thickness − press (spring compression), pen up = depth + paper + a lift.
//  - The nozzle probes the bed while homing; a pen sticking out below it would hit first. So the pen
//    starts parked (held 8 mm up by the park pin), the G-code homes, then pauses so the pin can be
//    pulled, then draws.
//  - If lines look off, toHeightTest steps the pen down 0.1 mm per row to find the best height.
//  - The STL export suits holders made to be sliced with their own profile (e.g. TeQiller's A1
//    Plotter Module). Not holder v4: a slicer homes without the pause needed to drop the pen.
import { FORMATS } from '../../data/catalog';
import type { FormatKey } from '../../types';
import { EDGE_CLEARANCE, orderStrokes, plotStats, type Plot } from './plot';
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
  /**
   * 0: pauses wait for Resume on the printer. The A1's pause routine sets the nozzle to 90 °C and
   * Resume waits for the temperature from before the pause, so the file sets 90 °C itself first.
   * Above 0: pauses are a fixed wait of this many seconds instead, and the nozzle stays cold.
   */
  pauseSeconds: number;
  /**
   * Probe the plate under the paper after homing (G29) and switch on mesh compensation, so the pen
   * follows a warped or tilted plate. Without it every 0.1 mm of plate height shows in the line.
   */
  levelBed: boolean;
  /** Also draw a frame inside the paper edges, to check the alignment and measure the pen offset. */
  outline: boolean;
  /** Business cards: plot each on its own card, or several on an A5 / A4 sheet with cut lines. */
  cardSheet: CardSheet;
  /** Business cards on their own: also draw the card's full outline, to cut it from a bigger sheet. */
  cardCutLine: boolean;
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
  // Measured with the alignment frame on pen holder v4.
  penOffsetX: -3,
  penOffsetY: 25,
  // Holder v4: pen fitted with the nozzle at Z4 and the tip resting on the bare plate.
  penDepth: 4,
  // Spring compression while drawing: about 0.9 N on the tip (10-leg spring, estimated ~0.6 N/mm).
  press: 1.5,
  lift: 2,
  // Felt-tip pens like Stabilo get thin, broken lines when they move fast.
  drawSpeed: 30,
  travelSpeed: 150,
  zSpeed: 20,
  pauseToLowerPen: true,
  pauseSeconds: 0,
  levelBed: true,
  outline: false,
  cardSheet: 'card',
  cardCutLine: false,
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

function frame(w: number, h: number, i: number): Polyline {
  return [
    [i, i],
    [w - i, i],
    [w - i, h - i],
    [i, h - i],
    [i, i],
  ];
}

/** What the pen draws on one sheet: the design plus the frames the settings ask for. */
function sheetStrokes(format: FormatKey, sheet: Sheet, s: MachineSettings): Polyline[] {
  const { w, h, strokes } = sheet.plot;
  const extra: Polyline[] = [];
  if (s.outline) extra.push(frame(w, h, OUTLINE_INSET));
  if (format === 'card' && s.cardCutLine) extra.push(frame(w, h, 0));
  return [...extra, ...strokes];
}

/** Business cards on their own stock, or several on an A5 / A4 sheet. */
export type CardSheet = 'card' | 'a5' | 'a4';

export interface CardGrid {
  cols: number;
  rows: number;
  /** Cards turned a quarter turn clockwise. */
  turned: boolean;
  /** Top-left corner of the grid and size of one cell, sheet mm. */
  x0: number;
  y0: number;
  cw: number;
  ch: number;
  perSheet: number;
}

/**
 * Where business cards go on a bigger sheet: a grid kept clear of the magnets at the sheet edges and
 * inside the part of the sheet the pen can reach on the plate (A4 is taller than the plate), turned
 * a quarter turn if more cards fit that way.
 */
export function cardGrid(sheet: Exclude<CardSheet, 'card'>, s: MachineSettings): CardGrid {
  const S = FORMATS[sheet];
  const C = FORMATS.card;
  const p = s.paper[sheet];
  // Sheet mm the nozzle can reach: invert toNozzle for the plate's edges.
  const left = Math.max(EDGE_CLEARANCE, -p.x - s.penOffsetX);
  const right = Math.min(S.w - EDGE_CLEARANCE, BED.w - p.x - s.penOffsetX);
  const top = Math.max(EDGE_CLEARANCE, p.y + S.h + s.penOffsetY - BED.h);
  const bottom = Math.min(S.h - EDGE_CLEARANCE, p.y + S.h + s.penOffsetY);
  const fit = (w: number, h: number) => [Math.max(0, Math.floor((right - left) / w)), Math.max(0, Math.floor((bottom - top) / h))];
  const [c1, r1] = fit(C.w, C.h);
  const [c2, r2] = fit(C.h, C.w);
  const turned = c2 * r2 > c1 * r1;
  const [cols, rows] = turned ? [c2, r2] : [c1, r1];
  const [cw, ch] = turned ? [C.h, C.w] : [C.w, C.h];
  return { cols, rows, turned, cw, ch, x0: (left + right - cols * cw) / 2, y0: (top + bottom - rows * ch) / 2, perSheet: cols * rows };
}

/**
 * Lay business cards out on A5 / A4 sheets, filling rows left to right. Cut lines run along every
 * card edge (shared edges once), only around the cards that are there.
 */
export function cardSheets(cards: { plot: Plot; label: string }[], sheet: Exclude<CardSheet, 'card'>, s: MachineSettings): Sheet[] {
  const S = FORMATS[sheet];
  const g = cardGrid(sheet, s);
  const out: Sheet[] = [];
  if (!g.perSheet) return out;
  for (let first = 0; first < cards.length; first += g.perSheet) {
    const batch = cards.slice(first, first + g.perSheet);
    const n = batch.length;
    const inRow = (r: number) => Math.max(0, Math.min(g.cols, n - r * g.cols));
    const inCol = (c: number) => Math.max(0, Math.min(g.rows, Math.ceil((n - c) / g.cols)));
    const cuts: Polyline[] = [];
    for (let r = 0; r <= g.rows; r++) {
      const len = Math.max(r > 0 ? inRow(r - 1) : 0, inRow(r));
      if (len) cuts.push([[g.x0, g.y0 + r * g.ch], [g.x0 + len * g.cw, g.y0 + r * g.ch]]);
    }
    for (let c = 0; c <= g.cols; c++) {
      const len = Math.max(c > 0 ? inCol(c - 1) : 0, inCol(c));
      if (len) cuts.push([[g.x0 + c * g.cw, g.y0], [g.x0 + c * g.cw, g.y0 + len * g.ch]]);
    }
    const strokes = batch.flatMap((card, i) => {
      const cx = g.x0 + (i % g.cols) * g.cw;
      const cy = g.y0 + Math.floor(i / g.cols) * g.ch;
      const place = ([x, y]: [number, number]): [number, number] => (g.turned ? [cx + FORMATS.card.h - y, cy + x] : [cx + x, cy + y]);
      return card.plot.strokes.map((l) => l.map(place));
    });
    const label = n > 1 ? `${batch[0].label} … ${batch[n - 1].label}` : batch[0].label;
    out.push({ label: `${S.label}, ${n} card${n > 1 ? 's' : ''}: ${label}`, plot: { w: S.w, h: S.h, strokes: orderStrokes([...strokes, ...cuts]), warnings: [] } });
  }
  return out;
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
  return sheets.some((sh) => sheetStrokes(format, sh, s).some((l) => l.some((p) => {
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

/** Nozzle temperature the A1 firmware holds during a pause (measured on the user's A1). */
const PAUSE_TEMP = 90;

/**
 * Wait for the user. `M400 U1` runs the printer's own pause: it heats the nozzle to PAUSE_TEMP and,
 * on Resume, waits until the nozzle is back at the temperature set before the pause. Starting from
 * a cold nozzle that meant a long cool-down, so the target is set to PAUSE_TEMP first and switched
 * off again after Resume. A timed pause (M400 S) skips the pause routine and never heats.
 */
function pause(s: MachineSettings, what: string): string[] {
  if (s.pauseSeconds > 0) {
    const sec = Math.round(s.pauseSeconds);
    return ['M400', `; >>> WAITING ${sec} s: ${what}. The printer carries on by itself.`, `M400 S${sec}`];
  }
  return [
    'M400',
    `M104 S${PAUSE_TEMP} ; the pause heats the nozzle to ${PAUSE_TEMP} anyway; with this target Resume needn't wait for it to cool`,
    `; >>> PAUSED: ${what}, then press Resume.`,
    'M400 U1',
    'M104 S0 ; nozzle off again',
  ];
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
    `; No extrusion.${s.pauseSeconds > 0 ? ' No heating.' : ` Pauses warm the nozzle to ${PAUSE_TEMP} C (printer firmware).`}${s.pauseToLowerPen ? ' Start with the pen PARKED (park pin in): the nozzle probes the bed while homing.' : ''}`,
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
  if (s.levelBed) {
    // Same as Bambu's own start G-code: ABL on, then a mesh over the area that gets drawn on.
    const [x0, y0] = to([0, F.h]);
    const [x1, y1] = to([F.w, 0]);
    const lo = (v: number) => Math.min(BED.w - 10, Math.max(0, v));
    const ax = lo(x0);
    const ay = lo(y0);
    push(
      'G29.2 S1 ; bed mesh compensation on',
      `G29 A1 X${fmt(ax)} Y${fmt(ay)} I${fmt(Math.max(10, Math.min(BED.w, x1) - ax))} J${fmt(Math.max(10, Math.min(BED.h, y1) - ay))} ; probe the plate under the paper (nozzle, no pen yet)`,
      'M400',
      `G1 Z${fmt(high)} F${fZ}`,
    );
  }
  if (s.pauseToLowerPen) {
    push(
      `G1 X${fmt(BED.w / 2)} Y${fmt(BED.h - 20)} F${fTravel} ; bring the bed forward`,
      ...pause(s, `pull the park pin so the pen drops (tip ${fmt(s.penDepth)} mm below the nozzle) and check the paper`),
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
        ...pause(s, `put in a fresh sheet (${job.label}) at the same spot`),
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
    '; done - push the pen up and put the park pin back in before the next job homes',
    '',
  );
  return g.join('\n');
}

export function toGcode(format: FormatKey, sheets: Sheet[], s: MachineSettings, title: string): string {
  const down = penHeights(s, format).down;
  return buildGcode(
    format,
    sheets.map((sh) => {
      const strokes = sheetStrokes(format, sh, s);
      return { label: sh.label, strokes, zDown: strokes.map(() => down) };
    }),
    s,
    title,
  );
}

/** Press depths the pen-height test tries, mm past "tip just touches the paper". */
/**
 * Pen-height test: a ladder of lines that steps the pen down 0.1 mm per row, from 1 mm above the
 * height where the tip should touch the paper to 1 mm below it. Whatever the pen's real height,
 * some rows draw nothing and some draw clean lines; the best row gives the pen depth.
 * Always on an A5 sheet (A5 placement and thickness); row n lies n cm below the paper's top edge.
 */
// 19 rows, 1 cm apart from 1 cm below the top edge: the last one is 2 cm above A5's bottom edge.
export const HEIGHT_TEST = { rows: 19, top: 0.8, step: 0.1 };

/** Nozzle Z of row `row` (1 = top) in a height test made with these settings. */
export function heightTestZ(s: MachineSettings, row: number): number {
  return round(penHeights(s, 'a5').touch + HEIGHT_TEST.top - (row - 1) * HEIGHT_TEST.step);
}

/** Pen depth that makes the pen draw at the height of `row`, the best row of a height test made with these settings. */
export function penDepthFromRow(s: MachineSettings, row: number): number {
  return round(heightTestZ(s, row) + s.press - s.paper.a5.thickness, 2);
}

export function toHeightTest(s: MachineSettings): string {
  const strokes: Polyline[] = [];
  const zDown: number[] = [];
  for (let row = 1; row <= HEIGHT_TEST.rows; row++) {
    strokes.push([
      [20, row * 10],
      [80, row * 10],
    ]);
    zDown.push(Math.max(0, heightTestZ(s, row)));
  }
  const rows = zDown.map((z, i) => `row ${i + 1} Z${fmt(z)}`).join(', ');
  return buildGcode('a5', [{ label: 'pen-height test', strokes, zDown }], s, `Pen-height test on A5, top to bottom (row n is n cm below the top edge): ${rows}`);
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
