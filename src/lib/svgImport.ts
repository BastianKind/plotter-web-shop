// Turns an uploaded SVG (a logo, say) into a clean, single-colour drawing the pen can follow.
import { matrixScale, readSvg, type Matrix, type Polyline, type SvgShape } from './plot/svgpath';

export interface ImportedSvg {
  /** Rebuilt SVG: only paths, drawn in currentColor (the pen), cropped to the artwork. */
  markup: string;
  /** Width / height of the cropped artwork. */
  aspect: number;
  /** Things in the file the pen can't draw. */
  notes: string[];
}

/** Path data may only hold commands and numbers; anything else is dropped. */
const SAFE_D = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;
/** White parts stay white: they cover ink drawn before them, and the pen leaves them blank. */
const PAPER = '#ffffff';

const fmt = (v: number) => String(+v.toFixed(3));
const isIdentity = (m: Matrix) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;

function area(lines: Polyline[]) {
  let a = 0;
  for (const l of lines) {
    let s = 0;
    for (let i = 0; i < l.length; i++) {
      const [x0, y0] = l[i];
      const [x1, y1] = l[(i + 1) % l.length];
      s += x0 * y1 - x1 * y0;
    }
    a = Math.max(a, Math.abs(s) / 2);
  }
  return a;
}

const NOTES: Record<string, string> = {
  text: 'Text in the SVG is left out. Convert it to outlines (paths) in your design tool first.',
  image: 'Pictures embedded in the SVG are left out, the pen can only follow lines.',
  use: 'Reused symbols (<use>) in the SVG are left out. Expand them to paths first.',
  foreignobject: 'HTML content in the SVG is left out.',
};

/** Throws an Error with a customer-facing message if nothing in the file can be drawn. */
export function importSvg(text: string): ImportedSvg {
  const { viewBox, shapes: read, unsupported } = readSvg(text, (vb) => Math.max(vb[2], vb[3]) / 2000);
  if (unsupported.includes('invalid')) throw new Error('That file isn’t a valid SVG.');
  const notes = unsupported.map((t) => NOTES[t]).filter(Boolean);
  let shapes: SvgShape[] = read.filter((s) => SAFE_D.test(s.d));

  // A first shape that covers (nearly) the whole canvas is a background, not part of the artwork.
  if (shapes.length > 1 && shapes[0].fill && area(shapes[0].lines) >= 0.9 * viewBox[2] * viewBox[3]) shapes = shapes.slice(1);
  // White artwork, made for a dark background: draw the white parts.
  if (!shapes.some((s) => s.fill === 'ink' || s.stroke === 'ink')) shapes = shapes.map((s) => ({ ...s, fill: s.fill && 'ink', stroke: s.stroke && 'ink' }));
  // White shapes under all the ink would be white on white.
  const firstInk = shapes.findIndex((s) => s.fill === 'ink' || s.stroke === 'ink');
  if (firstInk < 0) throw new Error(['There’s nothing in that SVG the pen could draw.', ...notes].join(' '));
  shapes = shapes.slice(firstInk);

  // Crop to the ink, so empty space around the artwork doesn't push it around in its box.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of shapes) {
    const pad = s.stroke === 'ink' ? s.strokeWidth / 2 : 0;
    if (s.fill !== 'ink' && !pad) continue;
    for (const [x, y] of s.lines.flat()) {
      x0 = Math.min(x0, x - pad);
      y0 = Math.min(y0, y - pad);
      x1 = Math.max(x1, x + pad);
      y1 = Math.max(y1, y + pad);
    }
  }
  const margin = Math.max(x1 - x0, y1 - y0) * 0.01;
  x0 -= margin;
  y0 -= margin;
  const w = x1 - x0 + margin;
  const h = y1 - y0 + margin;

  const body = shapes
    .map((s) => {
      const a = [`d="${s.d.replace(/\s+/g, ' ').trim()}"`];
      if (!isIdentity(s.m)) a.push(`transform="matrix(${s.m.map(fmt).join(' ')})"`);
      a.push(`fill="${s.fill === 'ink' ? 'currentColor' : s.fill === 'paper' ? PAPER : 'none'}"`);
      if (s.fill && s.evenOdd) a.push('fill-rule="evenodd"');
      if (s.stroke)
        a.push(`stroke="${s.stroke === 'ink' ? 'currentColor' : PAPER}" stroke-width="${fmt(s.strokeWidth / matrixScale(s.m))}" stroke-linecap="round" stroke-linejoin="round"`);
      return `<path ${a.join(' ')}/>`;
    })
    .join('');
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x0, y0, w, h].map(fmt).join(' ')}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${body}</svg>`;
  return { markup, aspect: w / h, notes };
}
