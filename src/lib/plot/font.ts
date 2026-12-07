// Single-stroke ("engraving") fonts for the pen. Web fonts like Caveat are outlines, which a pen
// would draw as hollow letters, so the plot swaps each handwriting style for a stroke font.
// Fonts: EMS fonts by Sheldon B. Michaels (SIL OFL) and the Hershey fonts (Dr. A. V. Hershey, NBS),
// as SVG fonts from the hersheytext package. See src/assets/plotter-fonts/README.md.
import allure from '../../assets/plotter-fonts/EMSAllure.svg?raw';
import readability from '../../assets/plotter-fonts/EMSReadability.svg?raw';
import tech from '../../assets/plotter-fonts/EMSTech.svg?raw';
import script from '../../assets/plotter-fonts/HersheyScript1.svg?raw';
import type { HandKey } from '../../types';
import { layoutText as layoutWith, parseSvgFont, type LayoutBox, type LayoutResult, type StrokeFont, type TextLine } from './layout';

export type { LayoutBox, LayoutResult, StrokeFont, TextLine };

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

const cache = new Map<StrokeFontKey, StrokeFont>();

export function loadFont(key: StrokeFontKey): StrokeFont {
  const hit = cache.get(key);
  if (hit) return hit;
  const out = parseSvgFont(STROKE_FONTS[key].svg);
  cache.set(key, out);
  return out;
}

/** Lay out text with one of the bundled pen fonts, or with a font built from the customer's handwriting. */
export function layoutText(font: StrokeFontKey | StrokeFont, paragraphs: TextLine[], box: LayoutBox, align: 'left' | 'center' | 'right' | 'justify'): LayoutResult {
  return layoutWith(typeof font === 'string' ? loadFont(font) : font, paragraphs, box, align);
}
