import type { Box, Item } from '../types';

/** Move, a corner (keeps the aspect ratio of icons and images) or an edge (one axis only). */
export type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const half = (v: number) => Math.round(v * 2) / 2;

/**
 * New box after dragging by (dx, dy) millimetres, in the box's own (unrotated) frame.
 * Keeps the box inside `bounds` (the paper; null for none), respects a minimum size and,
 * for corner drags, keeps the aspect ratio of icons and images. The opposite corner or edge stays put.
 */
export function dragBox(kind: Item['kind'], mode: DragMode, o: Box, dx: number, dy: number, bounds: { w: number; h: number } | null): Box {
  const lo = bounds ? 0 : -Infinity;
  const W = bounds ? bounds.w : Infinity;
  const H = bounds ? bounds.h : Infinity;
  if (mode === 'move') {
    return { x: half(clamp(o.x + dx, lo, W - o.w)), y: half(clamp(o.y + dy, lo, H - o.h)), w: o.w, h: o.h };
  }
  const minW = kind === 'text' ? 12 : 5;
  const minH = kind === 'text' ? 6 : 5;
  const west = mode.includes('w');
  const east = mode.includes('e');
  const north = mode.includes('n');
  const south = mode.includes('s');
  let left = o.x;
  let top = o.y;
  let right = o.x + o.w;
  let bottom = o.y + o.h;

  if (west) left = clamp(o.x + dx, lo, right - minW);
  if (east) right = clamp(right + dx, left + minW, W);
  if (north) top = clamp(o.y + dy, lo, bottom - minH);
  if (south) bottom = clamp(bottom + dy, top + minH, H);

  if (kind !== 'text' && mode.length === 2) {
    const ratio = o.h / o.w;
    let w = right - left;
    let h = w * ratio;
    if (north) {
      top = bottom - h;
      if (top < lo) {
        top = lo;
        h = bottom - lo;
        w = h / ratio;
      }
    } else {
      bottom = top + h;
      if (bottom > H) {
        bottom = H;
        h = H - top;
        w = h / ratio;
      }
    }
    if (west) left = right - w;
    else right = left + w;
  }
  return { x: half(left), y: half(top), w: half(right - left), h: half(bottom - top) };
}

/** The point of the box that stays put while dragging this handle, in the box's unrotated frame. */
function anchorOf(mode: Exclude<DragMode, 'move'>, b: Box): [number, number] {
  const x = mode.includes('w') ? b.x + b.w : mode.includes('e') ? b.x : b.x + b.w / 2;
  const y = mode.includes('n') ? b.y + b.h : mode.includes('s') ? b.y : b.y + b.h / 2;
  return [x, y];
}

function turn([x, y]: [number, number], b: Box, a: number): [number, number] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
}

/**
 * Like dragBox, for a box turned by `o.rot` degrees: the drag (dx, dy, in paper mm) is measured along the
 * box's own axes, and the box is shifted so the opposite corner or edge stays where it is on the paper.
 */
export function dragTurnedBox(kind: Item['kind'], mode: DragMode, o: Box, dx: number, dy: number, paper: { w: number; h: number }): Box {
  const a = ((o.rot ?? 0) * Math.PI) / 180;
  if (!a || mode === 'move') return dragBox(kind, mode, o, dx, dy, paper);
  const lx = dx * Math.cos(a) + dy * Math.sin(a);
  const ly = -dx * Math.sin(a) + dy * Math.cos(a);
  const b = dragBox(kind, mode, o, lx, ly, null);
  const before = turn(anchorOf(mode, o), o, a);
  const after = turn(anchorOf(mode, b), b, a);
  return { ...b, x: half(b.x + before[0] - after[0]), y: half(b.y + before[1] - after[1]) };
}
