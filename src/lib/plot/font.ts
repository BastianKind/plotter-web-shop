// Single-stroke ("engraving") fonts for the pen. Web fonts like Caveat are outlines, which a pen
// would draw as hollow letters, so the plot swaps each handwriting style for a stroke font.
// Fonts: EMS fonts by Sheldon B. Michaels (SIL OFL) and the Hershey fonts (Dr. A. V. Hershey, NBS),
// as SVG fonts from the hersheytext package. See src/assets/plotter-fonts/README.md.
import allure from '../../assets/plotter-fonts/EMSAllure.svg?raw';
import readability from '../../assets/plotter-fonts/EMSReadability.svg?raw';
import tech from '../../assets/plotter-fonts/EMSTech.svg?raw';
import script from '../../assets/plotter-fonts/HersheyScript1.svg?raw';
import type { HandKey } from '../../types';
import { flattenPath, type Polyline } from './svgpath';

export type StrokeFontKey = 'tech' | 'readability' | 'allure' | 'script';

export const STROKE_FONTS: Record<StrokeFontKey, { label: string; svg: string }> = {
  tech: { label: 'EMS Tech (casual)', svg: tech },
  readability: { label: 'EMS Readability (upright)', svg: readability },
  allure: { label: 'EMS Allure (script)', svg: allure },
  script: { label: 'Hershey Script (cursive)', svg: script },
};

/** Which stroke font stands in for each handwriting style on the website. */
export const HAND_TO_STROKE: Record<HandKey, StrokeFontKey> = {
  jamie: 'tech',
  noah: 'readability',
  lea: 'script',
  own: 'tech',
};

interface Glyph {
  adv: number;
  /** Strokes in font units, y up, baseline at 0. */
  lines: Polyline[];
}

export interface StrokeFont {
  unitsPerEm: number;
  glyphs: Map<string, Glyph>;
  space: number;
  /** Height of a lowercase "x", used to match the visual size of the web fonts. */
  xHeight: number;
}

const cache = new Map<StrokeFontKey, StrokeFont>();

export function loadFont(key: StrokeFontKey): StrokeFont {
  const hit = cache.get(key);
  if (hit) return hit;
  const doc = new DOMParser().parseFromString(STROKE_FONTS[key].svg, 'image/svg+xml');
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
  const out: StrokeFont = { unitsPerEm: Number(face?.getAttribute('units-per-em') ?? 1000), glyphs, space: glyphs.get(' ')?.adv ?? defAdv, xHeight };
  cache.set(key, out);
  return out;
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
  ' ': ' ',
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
  missing: Set<string>;
  clipped: boolean;
}

/**
 * Lay out text in a box like the web preview does (CSS `pre-wrap`, line-height 1.3, align),
 * returning pen strokes in paper millimetres (y down).
 */
export function layoutText(fontKey: StrokeFontKey, paragraphs: TextLine[], box: LayoutBox, align: 'left' | 'center' | 'right' | 'justify'): LayoutResult {
  const font = loadFont(fontKey);
  const missing = new Set<string>();
  const out: Polyline[] = [];
  let clipped = false;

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
        if (g) for (const l of g.lines) out.push(l.map(([gx, gy]) => [x + gx * k, baseline - gy * k]));
        x += adv(c) * k + (c === ' ' ? extra : 0);
      }
    });
  }
  return { lines: out, missing, clipped };
}
