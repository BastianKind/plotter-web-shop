export type Step = 'paper' | 'recipients' | 'design' | 'checkout' | 'done';
/** One note to one address, the same design many times (e.g. business cards), or a personal card per recipient. */
export type Mode = 'single' | 'copies' | 'bulk';
export type FormatKey = 'a4' | 'a5' | 'card';
export type HandKey = 'jamie' | 'noah' | 'lea' | 'own';
export type PenKey = 'stabilo88' | 'fcF' | 'fcS';
export type SizeKey = 'small' | 'medium' | 'large' | 'mixed';
export type Align = 'left' | 'center' | 'right' | 'justify';
export type Delivery = 'direct' | 'bundle';
export type Shipping = 'standard' | 'express';
export type IconKey =
  | 'sun'
  | 'flower'
  | 'leaf'
  | 'star'
  | 'mountain'
  | 'sparkle'
  | 'heart'
  | 'smile'
  | 'gift'
  | 'cake'
  | 'cup'
  | 'music';

/** Position and size on the paper, in millimetres. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation around the box centre in degrees, clockwise. Missing means 0. */
  rot?: number;
}

export interface TextItem extends Box {
  id: string;
  kind: 'text';
  text: string;
  size: SizeKey;
  align: Align;
}

export interface IconItem extends Box {
  id: string;
  kind: 'icon';
  icon: IconKey;
}

export interface ImageItem extends Box {
  id: string;
  kind: 'image';
  src: string;
  name: string;
}

/** A line icon from the Iconoir library, or the customer's own SVG (logo), drawn in the ink colour. */
export interface SvgItem extends Box {
  id: string;
  kind: 'svg';
  name: string;
  markup: string;
  /** Set for the customer's own SVG; only those offer the filled / outline choice. */
  uploaded?: boolean;
  /** Draw only the outlines of filled areas instead of filling them in. */
  outline?: boolean;
}

export type Item = TextItem | IconItem | ImageItem | SvgItem;

export interface Recipient {
  first: string;
  last: string;
  street: string;
  plz: string;
  city: string;
}

/**
 * The customer's own letters, written once on the writing pad. Strokes are kept as written
 * (pad units, y up, baseline at 0, see PAD in lib/handwriting.ts) so they can be re-processed later.
 */
export interface Handwriting {
  /** Per character: one or more versions, each a list of strokes of [x, y] points. */
  glyphs: Record<string, number[][][][]>;
  updatedAt: number;
}

export interface Look {
  hand: HandKey;
  /** The pen (see PENS). Called `ink` because older orders stored an ink colour here. */
  ink: PenKey;
  /** Only used with hand 'own'. Kept when another style is picked, so switching back doesn't lose it. */
  handwriting?: Handwriting;
}

export interface PlacedOrder {
  number: string;
  mode: Mode;
  firstName: string;
  email: string;
  count: number;
  total: number;
  direct: boolean;
  express: boolean;
  placedAt: number;
}
