// Lays out text with a single-stroke font. Shared by the plot (admin) and, for the customer's own
// handwriting, by the shop preview, so both draw exactly the same strokes. No fonts are imported
// here, so the shop doesn't pull the pen fonts into its bundle.
import { flattenPath, type Polyline } from './svgpath';

export interface Glyph {
  adv: number;
  /** Strokes in font units, y up, baseline at 0. */
  lines: Polyline[];
  /** Other ways the same letter was written; used in turn so repeated letters differ. */
  alts?: Polyline[][];
  /** Drawn from the stand-in font because the customer hasn't written this one. */
  standIn?: boolean;
}

export interface StrokeFont {
  unitsPerEm: number;
  glyphs: Map<string, Glyph>;
  space: number;
  /** Height of a lowercase "x", used to match the visual size of the web fonts. */
  xHeight: number;
  /** Real handwriting: every letter is drawn slightly differently (size, slant, baseline). */
  natural?: boolean;
}

/** Read an SVG font (as in src/assets/plotter-fonts) into strokes. */
export function parseSvgFont(svg: string): StrokeFont {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const font = doc.querySelector('font');
  const face = doc.querySelector('font-face');
  const defAdv = Number(font?.getAttribute('horiz-adv-x') ?? 500);
  const glyphs = new Map<string, Glyph>();
  doc.querySelectorAll('glyph').forEach((g) => {
    const u = g.getAttribute('unicode');
    if (!u) return;
    glyphs.set(u, { adv: Number(g.getAttribute('horiz-adv-x') ?? defAdv), lines: flattenPath(g.getAttribute('d') ?? '', 8) });
  });
  const x = glyphs.get('x');
  const ys = x?.lines.flat().map((p) => p[1]) ?? [];
  const xHeight = ys.length ? Math.max(...ys) - Math.min(0, ...ys) : 300;
  return { unitsPerEm: Number(face?.getAttribute('units-per-em') ?? 1000), glyphs, space: glyphs.get(' ')?.adv ?? defAdv, xHeight };
}

/** Characters the fonts don't have, swapped for close ones. */
const FALLBACK: Record<string, string> = {
  '’': "'",
  '‘': "'",
  '‚': ',',
  '“': '"',
  '”': '"',
  '„': '"',
  '…': '...',
  '·': '-',
  '•': '-',
  ' ': ' ',
  '−': '-',
};

/** The Caveat-like web fonts have an x-height of roughly 0.4 em; the plot uses the same. */
const TARGET_X_HEIGHT = 0.4;

export interface TextLine {
  text: string;
  /** Font size in mm. */
  size: number;
}

export interface LayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutResult {
  lines: Polyline[];
  /** Strokes of letters borrowed from the stand-in font (already included in `lines`). */
  standIn: Polyline[];
  /** Characters the font can't draw at all; they are left out. */
  missing: Set<string>;
  /** Characters drawn with the stand-in font. */
  borrowed: Set<string>;
  clipped: boolean;
  /** Height of all rows, in mm, including ones cut off by the box. */
  height: number;
}

/** Small deterministic random numbers, so the preview and the pen get the same "random" wobble. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296 - 0.5; // -0.5 … 0.5
  };
}

/**
 * Lay out text in a box like the web preview does (CSS `pre-wrap`, line-height 1.3, align),
 * returning pen strokes in paper millimetres (y down).
 */
export function layoutText(font: StrokeFont, paragraphs: TextLine[], box: LayoutBox, align: 'left' | 'center' | 'right' | 'justify'): LayoutResult {
  const missing = new Set<string>();
  const borrowed = new Set<string>();
  const out: Polyline[] = [];
  const standIn: Polyline[] = [];
  const seen = new Map<string, number>();
  let clipped = false;
  let glyphNo = 0;

  const chars = (s: string) =>
    Array.from(s)
      .flatMap((c) => {
        if (font.glyphs.has(c)) return [c];
        const f = FALLBACK[c];
        if (f) return Array.from(f);
        if (c !== '\n' && c !== '\r' && c !== '\t') missing.add(c);
        return c === '\t' ? [' '] : [];
      })
      .filter((c) => font.glyphs.has(c));
  const adv = (c: string) => font.glyphs.get(c)?.adv ?? font.space;
  const width = (cs: string[]) => cs.reduce((a, c) => a + adv(c), 0);

  let top = box.y;
  for (const para of paragraphs) {
    const k = (para.size * TARGET_X_HEIGHT) / font.xHeight; // font units → mm
    const lineH = para.size * 1.3;
    const maxW = box.w / k;
    // Split into words, keeping each word's trailing spaces for measuring.
    const words = chars(para.text)
      .join('')
      .split(/( +)/)
      .filter((w) => w !== '');
    const rows: string[][] = [];
    let row: string[] = [];
    let rowW = 0;
    const pushRow = () => {
      rows.push(row);
      row = [];
      rowW = 0;
    };
    for (const word of words) {
      const cs = Array.from(word);
      const ww = width(cs);
      if (word.trim() === '') {
        // Spaces hang at the end of a row (CSS pre-wrap), they never start a new one.
        row.push(...cs);
        rowW += ww;
        continue;
      }
      if (rowW + ww <= maxW || row.length === 0) {
        if (ww > maxW) {
          // overflow-wrap: anywhere — break inside the word.
          for (const c of cs) {
            if (rowW + adv(c) > maxW && row.length) pushRow();
            row.push(c);
            rowW += adv(c);
          }
        } else {
          row.push(...cs);
          rowW += ww;
        }
      } else {
        pushRow();
        row.push(...cs);
        rowW = ww;
      }
    }
    rows.push(row);

    rows.forEach((r, ri) => {
      const baseline = top + para.size * 1.0;
      top += lineH;
      if (baseline > box.y + box.h + para.size * 0.1) {
        if (r.some((c) => c.trim())) clipped = true;
        return;
      }
      // Trailing spaces don't count for alignment.
      let end = r.length;
      while (end > 0 && r[end - 1] === ' ') end--;
      const vis = r.slice(0, end);
      const lineW = width(vis) * k;
      const gaps = vis.filter((c) => c === ' ').length;
      const lastRow = ri === rows.length - 1;
      let x = box.x;
      let extra = 0;
      if (align === 'center') x += (box.w - lineW) / 2;
      else if (align === 'right') x += box.w - lineW;
      else if (align === 'justify' && !lastRow && gaps > 0) extra = (box.w - lineW) / gaps;
      for (const c of vis) {
        const g = font.glyphs.get(c);
        if (g && g.lines.length) {
          // Repeated letters take turns between the versions the customer wrote.
          const n = seen.get(c) ?? 0;
          seen.set(c, n + 1);
          const versions = [g.lines, ...(g.alts ?? [])];
          const lines = versions[n % versions.length];
          let place = ([gx, gy]: [number, number]): [number, number] => [x + gx * k, baseline - gy * k];
          if (font.natural) {
            // A hand never writes the same letter twice: a little size, slant and baseline wobble.
            const r = rng(glyphNo * 7919 + c.charCodeAt(0));
            const s = 1 + r() * 0.07;
            const rot = r() * 0.05;
            const dy = r() * 0.06 * font.xHeight;
            const cx = g.adv / 2;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            const x0 = x;
            place = ([gx, gy]) => {
              const ux = (gx - cx) * s;
              const uy = gy * s + dy;
              return [x0 + (cx + ux * cos - uy * sin) * k, baseline - (ux * sin + uy * cos) * k];
            };
          }
          for (const l of lines) {
            const pl = l.map(place);
            out.push(pl);
            if (g.standIn) standIn.push(pl);
          }
          if (g.standIn) borrowed.add(c);
          glyphNo++;
        }
        x += adv(c) * k + (c === ' ' ? extra : 0);
      }
    });
  }
  return { lines: out, standIn, missing, borrowed, clipped, height: top - box.y };
}
