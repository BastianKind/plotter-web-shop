import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { penOf } from '../data/catalog';
import { CHAR_SETS, PAD, designTexts, emptyHandwriting, finishStroke, isWritten, missingChars, neededChars } from '../lib/handwriting';
import { useShop } from '../state/shop';
import { Modal } from './Modal';
import { PaperSurface } from './Paper';
import { UiIcon } from './UiIcon';

/** Pad units are y up; SVG is y down. */
const strokePath = (strokes: number[][][]) => strokes.map((s) => 'M' + s.map(([x, y]) => `${x.toFixed(1)} ${(-y).toFixed(1)}`).join('L')).join('');
const VIEWBOX = `0 ${-PAD.top} ${PAD.w} ${PAD.top - PAD.bottom}`;

const GUIDES = [
  { y: PAD.cap, label: 'tall letters', cls: 'g-soft' },
  { y: PAD.xHeight, label: 'small letters', cls: 'g-mid' },
  { y: 0, label: 'line', cls: 'g-base' },
  { y: PAD.descender, label: 'tails (g, y)', cls: 'g-soft' },
];

/** One big square to write a single letter in, with a finger, a stylus or the mouse. */
function HandPad({ char, strokes, color, onStroke }: { char: string; strokes: number[][][]; color: string; onStroke: (stroke: number[][]) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const liveRef = useRef<number[][] | null>(null);
  const [live, setLive] = useState<number[][] | null>(null);

  const toPad = (e: { clientX: number; clientY: number }) => {
    const m = ref.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, -p.y];
  };
  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* not every pointer can be captured; the stroke still works while it stays on the pad */
    }
    const p = toPad(e);
    if (!p) return;
    liveRef.current = [p];
    setLive([p]);
  };
  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    const cur = liveRef.current;
    if (!cur) return;
    // Coalesced events keep fast strokes smooth on phones and tablets.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const p = toPad(ev);
      const last = cur[cur.length - 1];
      if (p && Math.hypot(p[0] - last[0], p[1] - last[1]) >= 2) cur.push(p);
    }
    setLive([...cur]);
  };
  const up = () => {
    const cur = liveRef.current;
    liveRef.current = null;
    setLive(null);
    if (cur) onStroke(finishStroke(cur));
  };

  return (
    <svg
      ref={ref}
      className="hw-pad"
      viewBox={VIEWBOX}
      role="img"
      aria-label={`Writing pad for “${char}”`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {GUIDES.map((g) => (
        <g key={g.label} className={`hw-guide ${g.cls}`}>
          <line x1={0} x2={PAD.w} y1={-g.y} y2={-g.y} />
          <text x={PAD.w - 18} y={-g.y - 12} textAnchor="end">
            {g.label}
          </text>
        </g>
      ))}
      <path d={strokePath(strokes)} fill="none" stroke={color} strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" />
      {live && <path d={strokePath([live])} fill="none" stroke={color} strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

function Tile({ char, strokes, current, needed, onPick }: { char: string; strokes: number[][][] | undefined; current: boolean; needed: boolean; onPick: () => void }) {
  const done = !!strokes?.length;
  return (
    <button
      type="button"
      className={`hw-tile${current ? ' is-current' : ''}${done ? ' is-done' : ''}`}
      aria-label={`${char}${done ? ', written' : needed ? ', still to write' : ''}`}
      aria-pressed={current}
      onClick={onPick}
    >
      {done ? (
        <svg viewBox={VIEWBOX} aria-hidden="true">
          <line className="hw-tile-base" x1={0} x2={PAD.w} y1={0} y2={0} />
          <path d={strokePath(strokes)} fill="none" stroke="currentColor" strokeWidth={40} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span className="hw-tile-char">{char}</span>
      )}
      {!done && needed && <span className="hw-tile-dot" aria-hidden="true" />}
    </button>
  );
}

/**
 * The customer writes each letter once. Every stroke is saved as it is drawn and the paper
 * preview updates right away, so letters turn from grey (stand-in) to the customer's own.
 */
export function HandwritingStudio({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useShop();
  const hw = state.look.handwriting;
  const color = penOf(state.look.ink).color;
  const bulk = state.mode === 'bulk';
  const needed = useMemo(() => neededChars(designTexts(state.items, bulk ? state.recipients : [])), [state.items, state.recipients, bulk]);
  const tabs = useMemo(() => [{ key: 'note', label: 'Your note', chars: needed }, ...CHAR_SETS], [needed]);
  const [tabKey, setTabKey] = useState('note');
  const [cur, setCur] = useState('a');
  const tab = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const strokes = hw?.glyphs[cur]?.[0] ?? [];
  const missing = missingChars(hw, needed);
  const neededSet = useMemo(() => new Set(needed), [needed]);

  // Each time it opens, start at the first letter the note still needs.
  useEffect(() => {
    if (!open) return;
    const first = missingChars(state.look.handwriting, needed)[0];
    setTabKey(needed.length ? 'note' : 'lower');
    setCur(first ?? needed[0] ?? 'a');
  }, [open]);

  const save = (next: number[][][]) => {
    const base = hw ?? emptyHandwriting();
    const glyphs = { ...base.glyphs };
    if (next.length) glyphs[cur] = [next, ...(base.glyphs[cur]?.slice(1) ?? [])];
    else delete glyphs[cur];
    dispatch({ type: 'SET_HANDWRITING', handwriting: { glyphs, updatedAt: Date.now() } });
  };

  const go = (dir: 1 | -1) => {
    const cs = tab.chars;
    const i = cs.indexOf(cur);
    if (dir === -1) {
      setCur(cs[(i - 1 + cs.length) % cs.length] ?? cur);
      return;
    }
    // Forward: the next letter in this group that isn't written yet, else simply the next one.
    const after = [...cs.slice(i + 1), ...cs.slice(0, Math.max(0, i))];
    setCur(after.find((c) => !isWritten(hw, c)) ?? cs[(i + 1) % cs.length] ?? cur);
  };

  const pick = (c: string) => {
    if (!tab.chars.includes(c)) {
      const home = neededSet.has(c) ? tabs[0] : tabs.find((t) => t.chars.includes(c));
      if (!home) return;
      setTabKey(home.key);
    }
    setCur(c);
  };

  // Keyboard: Enter = next letter, Ctrl+Z = undo the last stroke, typing a letter jumps to it.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (strokes.length) save(strokes.slice(0, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(1);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.trim()) {
      pick(e.key);
    }
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const recipient = bulk ? (state.recipients[state.previewIdx] ?? null) : null;
  const written = (cs: string[]) => cs.filter((c) => isWritten(hw, c)).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your own handwriting"
      className="modal-xl"
      footer={
        <div className="hw-foot">
          <p className="muted small">
            <UiIcon name="lock" size={14} /> Your letters are only used for your orders and are deleted 30 days after the last delivery. We never ask for your signature.
          </p>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {missing.length ? 'Done for now' : 'Done'} <UiIcon name="check" size={16} />
          </button>
        </div>
      }
    >
      <p className="hw-intro">
        Write each letter once, between the lines. The pen follows your strokes, so the machine writes <em>your</em> letters, not a font. A finger on a phone or a pen on a tablet works best.
      </p>

      <div className="tabs hw-tabs" role="tablist" aria-label="Letter groups">
        {tabs.map((t) =>
          t.chars.length ? (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === tab.key} className="tab" onClick={() => {
                setTabKey(t.key);
                setCur(t.chars.includes(cur) ? cur : (t.chars.find((c) => !isWritten(hw, c)) ?? t.chars[0]));
              }}
            >
              {t.label}{' '}
              <span className="hw-count">
                {written(t.chars)}/{t.chars.length}
              </span>
            </button>
          ) : null,
        )}
      </div>

      <div className="hw-grid">
        <div className="hw-pad-col">
          <div className="hw-target">
            <span className="muted">Write</span> <span className="hw-target-char">{cur}</span>
            {neededSet.has(cur) && <span className="hw-target-tag">in your note</span>}
          </div>
          <HandPad char={cur} strokes={strokes} color={color} onStroke={(s) => save([...strokes, s])} />
          <div className="hw-pad-bar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(-1)} aria-label="Previous letter">
              <UiIcon name="arrowLeft" size={16} />
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!strokes.length} onClick={() => save(strokes.slice(0, -1))}>
              <UiIcon name="undo" size={16} /> Undo stroke
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!strokes.length} onClick={() => save([])}>
              <UiIcon name="trash" size={16} /> Clear
            </button>
            <button type="button" className="btn btn-primary btn-sm hw-next" onClick={() => go(1)}>
              Next letter <UiIcon name="arrowRight" size={16} />
            </button>
          </div>
          <p className="muted tiny">Enter = next letter · Ctrl+Z = undo stroke · type a letter to jump to it</p>
        </div>

        <div className="hw-side">
          <div className="hw-strip" role="group" aria-label={`${tab.label}: pick a letter`}>
            {tab.chars.map((c) => (
              <Tile key={c} char={c} strokes={hw?.glyphs[c]?.[0]} current={c === cur} needed={neededSet.has(c)} onPick={() => setCur(c)} />
            ))}
          </div>

          {missing.length ? (
            <p className="hint">
              {needed.length - missing.length} of {needed.length} letters your note needs are written. Grey letters on the paper still use our stand-in style.
            </p>
          ) : (
            <p className="hw-done">
              <UiIcon name="check" size={16} /> Every letter your note needs is written. Writing the rest of a–z lets you change the words later.
            </p>
          )}

          <div className="hw-preview">
            <span className="label">Your note, as the pen will write it{recipient ? ` · for ${recipient.first}` : ''}</span>
            <PaperSurface format={state.format} look={state.look} items={state.items} recipient={recipient} width={state.format === 'card' ? 380 : 300} />
          </div>
        </div>
      </div>
    </Modal>
  );
}
