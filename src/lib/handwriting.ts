// The customer's own handwriting: written once on the writing pad, then used as the pen's font.
// Because the pad records the strokes themselves (not a picture), the machine can follow them
// directly. No tracing or vectorising is needed.
import { useEffect, useState } from 'react';
import { parseSvgFont, type Glyph, type StrokeFont } from './plot/layout';
import type { Polyline } from './plot/svgpath';
import { tokenize } from './personalize';
import type { Handwriting, Item, Recipient } from '../types';

/** Writing pad in font units: 1000 wide, y up, baseline at 0, with guide lines. */
export const PAD = { w: 1000, top: 860, bottom: -380, cap: 700, xHeight: 400, descender: -280 };

export const CHAR_SETS: { key: string; label: string; chars: string[] }[] = [
  { key: 'lower', label: 'a–z', chars: Array.from('abcdefghijklmnopqrstuvwxyz') },
  { key: 'upper', label: 'A–Z', chars: Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ') },
  { key: 'digits', label: '0–9', chars: Array.from('0123456789') },
  { key: 'signs', label: '. , ! ?', chars: Array.from('.,!?:;-\'"()&@/+') },
  { key: 'more', label: 'ä ö ü é', chars: Array.from('äöüÄÖÜéèàç') },
];

const ALL_CHARS = CHAR_SETS.flatMap((s) => s.chars);
const ORDER = new Map(ALL_CHARS.map((c, i) => [c, i]));

/** Typographic characters that are written like plain ones (same as the pen fonts do). */
const SAME_AS: Record<string, string> = { '’': "'", '‘': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '…': '.', '−': '-', '–': '-' };

export const emptyHandwriting = (): Handwriting => ({ glyphs: {}, updatedAt: Date.now() });

export const isWritten = (hw: Handwriting | undefined, c: string) => !!hw?.glyphs[c]?.[0]?.length;

export const writtenCount = (hw: Handwriting | undefined) => (hw ? Object.keys(hw.glyphs).filter((c) => isWritten(hw, c)).length : 0);

/** All words that end up on paper: bulk designs once per recipient, with the names filled in. */
export function designTexts(items: Item[], recipients: Recipient[]): string[] {
  const texts = items.filter((i) => i.kind === 'text').map((i) => i.text);
  const fill = (t: string, r: Recipient | null) =>
    tokenize(t)
      .map((s) => (s.kind === 'text' ? s.value : s.kind === 'unknown' ? s.raw : r ? r[s.field] : ''))
      .join('');
  if (!recipients.length) return texts.map((t) => fill(t, null));
  return texts.flatMap((t) => recipients.map((r) => fill(t, r)));
}

/** The characters a design needs, in pad order (a–z, A–Z, digits, signs, then anything else). */
export function neededChars(texts: string[]): string[] {
  const set = new Set<string>();
  for (const t of texts)
    for (const ch of Array.from(t)) {
      const c = SAME_AS[ch] ?? ch;
      if (c.trim()) set.add(c);
    }
  return [...set].sort((a, b) => (ORDER.get(a) ?? 999) - (ORDER.get(b) ?? 999) || a.localeCompare(b));
}

export const missingChars = (hw: Handwriting | undefined, needed: string[]) => needed.filter((c) => !isWritten(hw, c));

/** Ramer–Douglas–Peucker: drop points that don't change the shape by more than `eps` units. */
export function simplifyStroke(pts: number[][], eps = 3): number[][] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let far = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
    if (d > far) [far, at] = [d, i];
  }
  if (far <= eps) return [pts[0], pts[pts.length - 1]];
  return [...simplifyStroke(pts.slice(0, at + 1), eps).slice(0, -1), ...simplifyStroke(pts.slice(at), eps)];
}

/** A tap becomes a small closed loop, so the pen leaves a dot (for i, j, full stops). */
export function finishStroke(pts: number[][]): number[][] {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (len < 14) {
    const [x, y] = pts[0];
    const r = 9;
    return [
      [x - r, y],
      [x, y + r],
      [x + r, y],
      [x, y - r],
      [x - r, y],
    ];
  }
  return simplifyStroke(pts).map(([x, y]) => [Math.round(x), Math.round(y)]);
}

const LOWER_MID = Array.from('acemnorsuvwxz');

/** How tall the customer's small letters really are; they rarely hit the guide line exactly. */
function measureXHeight(hw: Handwriting): number {
  const tops = LOWER_MID.filter((c) => isWritten(hw, c))
    .map((c) => Math.max(...hw.glyphs[c][0].flat().map((p) => p[1])))
    .sort((a, b) => a - b);
  if (!tops.length) return PAD.xHeight;
  const mid = tops[Math.floor(tops.length / 2)];
  return Math.max(PAD.xHeight * 0.6, Math.min(PAD.xHeight * 1.6, mid));
}

const cache = new WeakMap<Handwriting, { standIn: StrokeFont | null; font: StrokeFont }>();

/**
 * Turn the written letters into a pen font. Each letter gets a little room on both sides; letters
 * the customer hasn't written come from the stand-in font, scaled to the same size and marked.
 */
export function handwritingFont(hw: Handwriting, standIn: StrokeFont | null): StrokeFont {
  const hit = cache.get(hw);
  if (hit && hit.standIn === standIn) return hit.font;
  const xh = measureXHeight(hw);
  const bearing = xh * 0.12;
  const glyphs = new Map<string, Glyph>();
  for (const [c, versions] of Object.entries(hw.glyphs)) {
    const written = versions.filter((v) => v.length);
    if (!written.length) continue;
    const bounds = written.map((v) => {
      const xs = v.flat().map((p) => p[0]);
      return [Math.min(...xs), Math.max(...xs)];
    });
    const width = bounds[0][1] - bounds[0][0];
    const place = (v: number[][][], i: number): Polyline[] => v.map((s) => s.map(([x, y]) => [x - bounds[i][0] + bearing, y]));
    const [first, ...alts] = written.map(place);
    glyphs.set(c, { adv: Math.max(width + 2 * bearing, xh * 0.45), lines: first, alts: alts.length ? alts : undefined });
  }
  glyphs.set(' ', { adv: xh * 0.75, lines: [] });
  if (standIn) {
    const k = xh / standIn.xHeight;
    for (const [c, g] of standIn.glyphs) {
      if (glyphs.has(c)) continue;
      glyphs.set(c, { adv: g.adv * k, lines: g.lines.map((l) => l.map(([x, y]) => [x * k, y * k])), standIn: true });
    }
  }
  const font: StrokeFont = { unitsPerEm: 1000, glyphs, space: xh * 0.75, xHeight: xh, natural: true };
  cache.set(hw, { standIn, font });
  return font;
}

// The stand-in for letters not written yet: EMS Tech, the same font that stood in for "own" before.
// Loaded on demand so the shop's first page stays light.
let standInFont: StrokeFont | null = null;
let loading: Promise<StrokeFont> | null = null;

export function loadStandIn(): Promise<StrokeFont> {
  if (!loading) loading = import('../assets/plotter-fonts/EMSTech.svg?raw').then((m) => (standInFont = parseSvgFont(m.default)));
  return loading;
}

export function useStandIn(): StrokeFont | null {
  const [font, setFont] = useState(standInFont);
  useEffect(() => {
    if (!font) loadStandIn().then(setFont);
  }, [font]);
  return font;
}

// Kept in this browser so a reload or a second order doesn't mean writing everything again.
// (A real shop keeps it in the customer's account; see docs/own-handwriting.md.)
const KEY = 'plotter.handwriting.v1';

export function loadHandwriting(): Handwriting | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    const hw = raw ? (JSON.parse(raw) as Handwriting) : undefined;
    return hw && typeof hw.glyphs === 'object' ? hw : undefined;
  } catch {
    return undefined;
  }
}

export function storeHandwriting(hw: Handwriting | undefined) {
  try {
    if (hw && writtenCount(hw)) localStorage.setItem(KEY, JSON.stringify(hw));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: keep it for this visit only */
  }
}
