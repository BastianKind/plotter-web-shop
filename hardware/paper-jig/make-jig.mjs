// Generates the paper alignment jig for the Bambu Lab A1 (pen plotting).
// Run: node hardware/paper-jig/make-jig.mjs   (no dependencies)
//
// The jig hooks onto the build plate's straight edges, away from the corners:
//   - Edge bar (print 2): one on the LEFT plate edge, one on the FRONT plate edge.
//     Its fence sits FENCE mm in from the plate edge. A5 sheets and business cards go into the
//     corner the two fences make: paper front-left corner at (FENCE, FENCE) from the plate corner.
//   - A4 front stop (print 1): A4 (297 mm) is longer than the 256 mm plate, so it overhangs the
//     front by A4_OVERHANG mm. This stop hooks over the front edge and holds the paper's front
//     edge out there; the left edge bar still sets X.
// Keep FENCE and A4_OVERHANG in sync with JIG in src/lib/plot/export.ts.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FENCE = 23; // fence face distance from the plate edge, mm
const A4_OVERHANG = 20.5; // A4 front edge in front of the plate edge, mm
const BAR = 1.6; // bar thickness = fence height above the plate
const LIP = 3; // flange thickness, outside the plate edge
const DROP = 2.5; // how far the flange reaches down past the plate surface
const BAR_LEN = 100;
const STOP_LEN = 25;
const STOP_LIP = 8; // A4 stop: how far it rests on the plate
const STOP_TOP = 0.8; // A4 stop: top surface height (paper rests on it)
const STOP_WALL = 1.6; // A4 stop: wall height above the paper surface
const STOP_WALL_T = 3; // A4 stop: wall thickness

/** Ear clipping for a simple counter-clockwise polygon. */
function triangulate(poly) {
  const idx = poly.map((_, i) => i);
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cross(a, b, p) > 0 && cross(b, c, p) > 0 && cross(c, a, p) > 0;
  while (idx.length > 3) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const [ia, ib, ic] = [idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]];
      const [a, b, c] = [poly[ia], poly[ib], poly[ic]];
      if (cross(a, b, c) <= 0) continue;
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(poly[j], a, b, c))) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) throw new Error('polygon is not simple / not counter-clockwise');
  }
  tris.push(idx);
  return tris;
}

/** Extrude a CCW 2D profile by `len`; `map(a, b, t)` places it in 3D. Returns triangles. */
function prism(poly, len, map) {
  const n = poly.length;
  const v = (i, t) => map(poly[i][0], poly[i][1], t);
  const out = [];
  for (const [a, b, c] of triangulate(poly)) {
    out.push([v(a, len), v(b, len), v(c, len)]);
    out.push([v(a, 0), v(c, 0), v(b, 0)]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    out.push([v(i, 0), v(j, 0), v(j, len)], [v(i, 0), v(j, len), v(i, len)]);
  }
  // Make every face point outwards, whatever handedness `map` has.
  const vol = out.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])), 0);
  return vol < 0 ? out.map(([a, b, c]) => [a, c, b]) : out;
}

/** Every edge must appear exactly twice, once in each direction: a closed, manifold mesh. */
function checkClosed(tris, name) {
  const edges = new Map();
  const key = (p) => p.map((x) => x.toFixed(4)).join(',');
  for (const t of tris)
    for (let i = 0; i < 3; i++) {
      const k = `${key(t[i])}>${key(t[(i + 1) % 3])}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  for (const [k, count] of edges) {
    const [a, b] = k.split('>');
    if (count !== 1 || edges.get(`${b}>${a}`) !== 1) throw new Error(`${name}: open or non-manifold edge ${k}`);
  }
}

const shift = (tris, dx, dy) => tris.map((t) => t.map(([x, y, z]) => [x + dx, y + dy, z]));

function stl(tris, header) {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write(header.slice(0, 80), 0, 'ascii');
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...nrm) || 1;
    for (const x of [...nrm.map((x) => x / l), ...a, ...b, ...c]) {
      buf.writeFloatLE(x, o);
      o += 4;
    }
    o += 2;
  }
  return buf;
}

// Edge bar, printed upside down: the face that lies on the plate in use is on top while printing,
// the fence face is at x = FENCE, the flange (x < 0) points up. No supports needed.
const barProfile = [
  [-LIP, 0],
  [FENCE, 0],
  [FENCE, BAR],
  [0, BAR],
  [0, BAR + DROP],
  [-LIP, BAR + DROP],
];
const edgeBar = shift(prism(barProfile, BAR_LEN, (u, h, t) => [u, t, h]), LIP, 0);

// A4 front stop, in use: v = distance behind the plate's front edge (negative = in front of it),
// z = height above the plate surface. Printed standing on its end so it needs no supports.
const stopProfile = [
  [-A4_OVERHANG - STOP_WALL_T, -DROP],
  [0, -DROP],
  [0, 0],
  [STOP_LIP, 0],
  [STOP_LIP, STOP_TOP],
  [-A4_OVERHANG, STOP_TOP],
  [-A4_OVERHANG, STOP_TOP + STOP_WALL],
  [-A4_OVERHANG - STOP_WALL_T, STOP_TOP + STOP_WALL],
];
const a4Stop = prism(stopProfile, STOP_LEN, (v, z, t) => [z + DROP, v + A4_OVERHANG + STOP_WALL_T, t]);

checkClosed(edgeBar, 'edge bar');
checkClosed(a4Stop, 'A4 stop');

const dir = dirname(fileURLToPath(import.meta.url));
const barW = LIP + FENCE;
const files = {
  'paper-jig-edge-bar.stl': edgeBar,
  'paper-jig-a4-front-stop.stl': a4Stop,
  // Everything for one print: two edge bars and the A4 stop, side by side.
  'paper-jig-plate.stl': [...edgeBar, ...shift(edgeBar, barW + 8, 0), ...shift(a4Stop, 2 * (barW + 8), 0)],
};
for (const [name, tris] of Object.entries(files)) {
  writeFileSync(join(dir, name), stl(tris, `plotter paper jig: ${name}`));
  console.log(`${name}: ${tris.length} triangles`);
}
