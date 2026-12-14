import type { FormatKey, HandKey, IconKey, PenKey, SizeKey } from '../types';

export interface FormatInfo {
  label: string;
  /** Paper size in mm. */
  w: number;
  h: number;
  price: number;
  sizeLabel: string;
  blurb: string;
  orientation: 'Portrait' | 'Landscape';
  noun: string;
  /** Used for counts, e.g. "50 business cards". */
  plural: string;
  badge?: string;
  /** Page margin in mm that the align buttons snap to. At least 10 mm: the plotter holds the paper with magnets at the edges. */
  margin: number;
  /** Handwriting sizes in mm, before the handwriting style's own factor. */
  type: { small: number; medium: number; large: number; lead: number };
}

export const FORMATS: Record<FormatKey, FormatInfo> = {
  a4: {
    label: 'A4',
    w: 210,
    h: 297,
    price: 2.5,
    sizeLabel: '210 × 297 mm',
    blurb: 'For longer letters & big ideas.',
    orientation: 'Portrait',
    noun: 'note',
    plural: 'A4 notes',
    margin: 22,
    type: { small: 6, medium: 8.5, large: 11, lead: 12 },
  },
  a5: {
    label: 'A5',
    w: 148,
    h: 210,
    price: 1.5,
    sizeLabel: '148 × 210 mm',
    blurb: 'A little room for something personal.',
    orientation: 'Portrait',
    noun: 'note',
    plural: 'A5 notes',
    badge: 'A little favorite',
    margin: 16,
    type: { small: 4.6, medium: 6.4, large: 8.4, lead: 9 },
  },
  card: {
    label: 'Business card',
    w: 85,
    h: 55,
    price: 0.8,
    sizeLabel: '85 × 55 mm',
    blurb: 'Small in size. Lasting in impression.',
    orientation: 'Landscape',
    noun: 'card',
    plural: 'business cards',
    margin: 10,
    type: { small: 2.8, medium: 4, large: 6, lead: 6.2 },
  },
};

export const FORMAT_ORDER: FormatKey[] = ['a4', 'a5', 'card'];

export interface HandInfo {
  label: string;
  short: string;
  family: string;
  /** Scales the handwriting so every style has a similar visual size. */
  factor: number;
  fee: number;
  hint?: string;
}

export const HANDS: Record<HandKey, HandInfo> = {
  jamie: { label: 'Jamie — easy & natural', short: 'Jamie', family: '"Caveat", "Segoe Print", cursive', factor: 1, fee: 0 },
  noah: { label: 'Noah — neat & upright', short: 'Noah', family: '"Kalam", "Segoe Print", cursive', factor: 0.82, fee: 0 },
  lea: { label: 'Lea — light & airy', short: 'Lea', family: '"Shadows Into Light Two", "Segoe Print", cursive', factor: 0.86, fee: 0 },
  own: {
    label: 'Your own handwriting',
    short: 'Your handwriting',
    family: '"Caveat", "Segoe Print", cursive',
    factor: 1,
    fee: 0.5,
    hint: '+ CHF 0.50 per piece',
  },
};

export const HAND_ORDER: HandKey[] = ['jamie', 'noah', 'lea', 'own'];

/** The pens we write with. `width` is the line width in mm, used for the admin's plot previews. */
export const PENS: Record<PenKey, { label: string; color: string; width: number }> = {
  stabilo88: { label: 'Black STABILO point 88 fine 0.4', color: '#1f2024', width: 0.4 },
  fcF: { label: 'Black Faber-Castell F 0.5', color: '#1f2024', width: 0.5 },
  fcS: { label: 'Black Faber-Castell S 0.3', color: '#1f2024', width: 0.3 },
};

export const DEFAULT_PEN: PenKey = 'stabilo88';

/** The pen of an order or design. Older orders stored an ink colour (charcoal, blue, sepia) and get the default pen. */
export const penOf = (key: string | undefined) => PENS[key as PenKey] ?? PENS[DEFAULT_PEN];

export const SIZES: Record<SizeKey, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  mixed: 'Mixed',
};

/**
 * Prices in CHF, worked out in PRICING.md: material, power and machine wear,
 * a minute of handling, then roughly doubled for margin.
 * Postage covers the A-Post stamp (CHF 1.20 in 2026, CHF 1.40 from 2027) plus packing.
 */
export const PRICES = {
  envelope: 0.5,
  standard: 1.5,
  express: 6,
  postEach: 1.5,
  bundleFlat: 9,
};

export const ICONS: { key: IconKey; label: string; group: 'nature' | 'love' }[] = [
  { key: 'sun', label: 'Sun', group: 'nature' },
  { key: 'heart', label: 'Heart', group: 'love' },
  { key: 'flower', label: 'Flower', group: 'nature' },
  { key: 'sparkle', label: 'Sparkle', group: 'love' },
  { key: 'leaf', label: 'Leaf', group: 'nature' },
  { key: 'star', label: 'Star', group: 'nature' },
  { key: 'smile', label: 'Smile', group: 'love' },
  { key: 'cup', label: 'Coffee', group: 'love' },
  { key: 'mountain', label: 'Mountains', group: 'nature' },
  { key: 'gift', label: 'Gift', group: 'love' },
  { key: 'cake', label: 'Cake', group: 'love' },
  { key: 'music', label: 'Music', group: 'love' },
];
