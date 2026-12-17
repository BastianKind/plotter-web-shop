import { useMemo, type CSSProperties } from 'react';
import { FORMATS, HANDS, penOf } from '../data/catalog';
import { handwritingFont, useStandIn, writtenCount } from '../lib/handwriting';
import { FIELD_LABEL, tokenize } from '../lib/personalize';
import { layoutText } from '../lib/plot/layout';
import type { Polyline } from '../lib/plot/svgpath';
import type { FormatKey, Item, Look, Recipient, TextItem } from '../types';
import { PaperIcon } from './PaperIcon';

function Line({ line, recipient }: { line: string; recipient: Recipient | null }) {
  return (
    <>
      {tokenize(line).map((s, i) => {
        if (s.kind === 'text') return <span key={i}>{s.value}</span>;
        if (s.kind === 'unknown')
          return (
            <mark key={i} className="unk">
              {s.raw}
            </mark>
          );
        return recipient ? (
          <span key={i}>{recipient[s.field]}</span>
        ) : (
          <mark key={i} className="tok">
            {FIELD_LABEL[s.field]}
          </mark>
        );
      })}
    </>
  );
}

const pathOf = (lines: Polyline[]) => lines.map((l) => 'M' + l.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')).join('');

/**
 * The customer's own handwriting, drawn with the same strokes and layout the pen will use.
 * Letters not written yet come from the stand-in font and show lighter.
 */
function OwnHandText({ item, format, look, recipient, scale }: { item: TextItem; format: FormatKey; look: Look; recipient: Recipient | null; scale: number }) {
  const standIn = useStandIn();
  const hw = look.handwriting!;
  const res = useMemo(() => {
    const sizes = FORMATS[format].type;
    const body = item.size === 'mixed' ? sizes.medium : sizes[item.size];
    const raw = item.text.split('\n');
    const leadIdx = item.size === 'mixed' ? raw.findIndex((l) => l.trim() !== '') : -1;
    const paras = raw.map((line, i) => ({
      text: tokenize(line)
        .map((s) => (s.kind === 'text' ? s.value : s.kind === 'unknown' ? s.raw : recipient ? recipient[s.field] : FIELD_LABEL[s.field]))
        .join(''),
      size: i === leadIdx ? sizes.lead : body,
    }));
    const r = layoutText(handwritingFont(hw, standIn), paras, { x: 0, y: 0, w: item.w, h: item.h }, item.align);
    const lent = new Set(r.standIn);
    return { own: pathOf(r.lines.filter((l) => !lent.has(l))), lent: pathOf(r.standIn), height: r.height };
  }, [hw, standIn, item.text, item.size, item.align, item.w, item.h, format, recipient]);
  const h = Math.max(item.h, res.height);
  const color = penOf(look.ink).color;
  return (
    <div className="pt pt-own">
      <svg viewBox={`0 0 ${item.w} ${h}`} style={{ width: item.w * scale, height: h * scale }} aria-label={item.text}>
        <path d={res.own} fill="none" stroke={color} strokeWidth={0.42} strokeLinecap="round" strokeLinejoin="round" />
        {res.lent && <path className="pt-standin" d={res.lent} fill="none" stroke={color} strokeWidth={0.42} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </div>
  );
}

function TextContent({ item, format, look, recipient, scale }: { item: TextItem; format: FormatKey; look: Look; recipient: Recipient | null; scale: number }) {
  if (look.hand === 'own' && writtenCount(look.handwriting) > 0) return <OwnHandText item={item} format={format} look={look} recipient={recipient} scale={scale} />;
  const sizes = FORMATS[format].type;
  const factor = HANDS[look.hand].factor;
  const body = (item.size === 'mixed' ? sizes.medium : sizes[item.size]) * factor * scale;
  const lines = item.text.split('\n');
  const leadIdx = item.size === 'mixed' ? lines.findIndex((l) => l.trim() !== '') : -1;
  return (
    <div className="pt" style={{ fontFamily: HANDS[look.hand].family, color: penOf(look.ink).color, fontSize: body, textAlign: item.align }}>
      {lines.map((line, i) => (
        <div key={i} className="pt-line" style={i === leadIdx ? { fontSize: sizes.lead * factor * scale } : undefined}>
          {line === '' ? ' ' : <Line line={line} recipient={recipient} />}
        </div>
      ))}
    </div>
  );
}

export function ItemContent({ item, format, look, recipient, scale }: { item: Item; format: FormatKey; look: Look; recipient: Recipient | null; scale: number }) {
  if (item.kind === 'text') return <TextContent item={item} format={format} look={look} recipient={recipient} scale={scale} />;
  if (item.kind === 'icon') return <PaperIcon icon={item.icon} color={penOf(look.ink).color} />;
  // Markup is either from the bundled Iconoir package or rebuilt from an upload by importSvg (paths only).
  if (item.kind === 'svg') {
    const pen = penOf(look.ink);
    const style = { color: pen.color, '--pen-px': `${Math.max(0.75, pen.width * scale)}px` } as CSSProperties;
    return <span className={`psvg${item.outline ? ' is-outline' : ''}`} style={style} dangerouslySetInnerHTML={{ __html: item.markup }} />;
  }
  return <img className="pimg" src={item.src} alt={item.name} draggable={false} />;
}

interface SurfaceProps {
  format: FormatKey;
  look: Look;
  items: Item[];
  width: number;
  recipient?: Recipient | null;
  className?: string;
  style?: CSSProperties;
}

/** A finished note, drawn to scale. Used for previews and thumbnails. */
export function PaperSurface({ format, look, items, width, recipient = null, className = '', style }: SurfaceProps) {
  const F = FORMATS[format];
  const scale = width / F.w;
  return (
    <div className={`paper ${className}`} style={{ width, height: F.h * scale, ...style }}>
      {items.map((it) => (
        <div key={it.id} className="pitem" style={{ left: it.x * scale, top: it.y * scale, width: it.w * scale, height: it.h * scale, transform: it.rot ? `rotate(${it.rot}deg)` : undefined }}>
          <ItemContent item={it} format={format} look={look} recipient={recipient} scale={scale} />
        </div>
      ))}
    </div>
  );
}
