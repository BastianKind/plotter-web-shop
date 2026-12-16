import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import logo from '../assets/logo.svg';
import { PaperSurface } from '../components/Paper';
import { UiIcon } from '../components/UiIcon';
import { FORMATS, HANDS, penOf } from '../data/catalog';
import { deleteOrder, hasServer, loadOrders, NeedsPassword, restoreDemoOrders, setAdminPassword, STATUS_LABEL, updateOrder, type OrderStatus, type StoredOrder } from '../lib/orders';
import { BED, DEFAULT_SETTINGS, OUTLINE_INSET, download, estimateSeconds, outOfBed, HEIGHT_TEST, heightTestZ, penDepthFromRow, penHeights, stlPlacement, toGcode, toHeightTest, toStl, toSvg, type MachineSettings, type PaperPlacement, type Sheet } from '../lib/plot/export';
import { writtenCount } from '../lib/handwriting';
import { HAND_TO_STROKE, STROKE_FONTS, type StrokeFontKey } from '../lib/plot/font';
import { buildPlot, defaultPenFont, plotStats, type PenFont, type Plot } from '../lib/plot/plot';
import { chf } from '../lib/pricing';
import type { Mode, Recipient } from '../types';

const MODE_LABEL: Record<Mode, string> = { single: 'One note', copies: 'Many copies', bulk: 'Sending to many' };
// v3: paper positions come from the paper jig. v2 settings (pen depth, press, offsets…) are kept,
// only their paper corners move to the jig's.
const SETTINGS_KEY = 'plotter.machine.v3';
const OLD_SETTINGS_KEY = 'plotter.machine.v2';

function loadSettings(): MachineSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const old = raw ? null : localStorage.getItem(OLD_SETTINGS_KEY);
    if (old) {
      const s = JSON.parse(old) as Partial<MachineSettings>;
      const d = DEFAULT_SETTINGS.paper;
      const th = (f: keyof typeof d) => s.paper?.[f]?.thickness ?? d[f].thickness;
      return { ...DEFAULT_SETTINGS, ...s, paper: { a4: { ...d.a4, thickness: th('a4') }, a5: { ...d.a5, thickness: th('a5') }, card: { ...d.card, thickness: th('card') } } };
    }
    if (raw) {
      const s = JSON.parse(raw) as Partial<MachineSettings>;
      const d = DEFAULT_SETTINGS.paper;
      return { ...DEFAULT_SETTINGS, ...s, paper: { a4: { ...d.a4, ...s.paper?.a4 }, a5: { ...d.a5, ...s.paper?.a5 }, card: { ...d.card, ...s.paper?.card } } };
    }
  } catch {
    /* fall through */
  }
  return DEFAULT_SETTINGS;
}

const when = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const slug = (s: string) => s.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const fullName = (r: Recipient) => `${r.first} ${r.last}`.trim();
const minutes = (sec: number) => (sec < 90 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`);

function PlotPreview({ plot, width, color, line }: { plot: Plot; width: number; color: string; line: number }) {
  const d = useMemo(() => plot.strokes.map((l) => 'M' + l.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')).join(''), [plot]);
  return (
    <svg className="paper plot-preview" viewBox={`0 0 ${plot.w} ${plot.h}`} style={{ width, height: (width * plot.h) / plot.w }} role="img" aria-label="Pen strokes">
      <path d={d} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NumField({ label, value, onChange, step = 1, unit }: { label: string; value: number; onChange: (v: number) => void; step?: number; unit?: string }) {
  const id = `ms-${slug(label)}`;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {unit && <span className="muted"> ({unit})</span>}
      </label>
      <input id={id} className="input" type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function HeightFromTest({ settings, onApply }: { settings: MachineSettings; onApply: (penDepth: number) => void }) {
  const [row, setRow] = useState(0);
  const [applied, setApplied] = useState<number | null>(null);
  const depth = row ? penDepthFromRow(settings, row) : null;
  const apply = () => {
    if (depth == null) return;
    onApply(depth);
    setApplied(depth);
    setRow(0);
  };
  return (
    <span className="admin-height">
      <select
        className="input"
        value={row}
        aria-label="Best row of the pen-height test"
        onChange={(e) => {
          setRow(Number(e.target.value));
          setApplied(null);
        }}
      >
        <option value={0}>Best row…</option>
        {Array.from({ length: HEIGHT_TEST.rows }, (_, i) => i + 1).map((r) => (
          <option key={r} value={r}>
            Row {r} ({r} cm from the top) · Z {heightTestZ(settings, r).toFixed(2)}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-ghost" disabled={depth == null} onClick={apply}>
        Use it{depth != null ? `: pen tip ${depth} mm below the nozzle` : ''}
      </button>
      {applied != null && <span className="muted small">Saved: {applied} mm. A new test now starts from this height.</span>}
    </span>
  );
}

function ExportPanel({ order, recipientIdx }: { order: StoredOrder; recipientIdx: number }) {
  const [settings, setSettings] = useState<MachineSettings>(loadSettings);
  const [font, setFont] = useState<PenFont>(defaultPenFont(order.look));
  const letters = writtenCount(order.look.handwriting);
  const pen = penOf(order.look.ink);
  const [allSheets, setAllSheets] = useState(false);
  const [sheetCount, setSheetCount] = useState(1);
  const bulk = order.mode === 'bulk';
  const F = FORMATS[order.format];

  useEffect(() => {
    setFont(defaultPenFont(order.look));
    setAllSheets(false);
    setSheetCount(1);
  }, [order.number, order.look.hand]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  const set = <K extends keyof MachineSettings>(key: K) => (v: MachineSettings[K]) => setSettings((s) => ({ ...s, [key]: v }));
  const paper = settings.paper[order.format];
  const setPaper = (patch: Partial<PaperPlacement>) => setSettings((s) => ({ ...s, paper: { ...s.paper, [order.format]: { ...paper, ...patch } } }));

  const recipient = bulk ? order.recipients[recipientIdx] ?? null : null;
  const plot = useMemo(() => buildPlot({ format: order.format, look: order.look, items: order.items, recipient, font }), [order, recipient, font]);
  const stats = plotStats(plot.strokes);
  const seconds = estimateSeconds(plot.strokes, settings);

  const sheets = (): Sheet[] => {
    if (bulk && allSheets) return order.recipients.map((r) => ({ label: fullName(r), plot: buildPlot({ format: order.format, look: order.look, items: order.items, recipient: r, font }) }));
    const label = recipient ? fullName(recipient) : order.customer.name;
    const n = order.mode === 'copies' ? Math.max(1, Math.min(order.count, sheetCount)) : 1;
    return Array.from({ length: n }, (_, i) => ({ plot, label: n > 1 ? `copy ${i + 1}` : label }));
  };
  const z = penHeights(settings, order.format);
  const offBed = outOfBed(order.format, [{ plot, label: '' }], settings);
  const placement = stlPlacement(order.format, plot, settings);
  const base = `${order.number}${recipient ? `-${slug(fullName(recipient))}` : ''}`;

  const exportGcode = () => {
    const list = sheets();
    const name = bulk && allSheets ? `${order.number}-all-${list.length}` : list.length > 1 ? `${base}-x${list.length}` : base;
    download(`${name}.gcode`, toGcode(order.format, list, settings, `Order ${order.number} · ${F.label} · ${list.length} sheet(s)`), 'text/plain');
  };

  return (
    <section className="panel admin-export">
      <div className="panel-head">
        <h2 className="panel-title">
          <UiIcon name="pen" /> Plot on the Bambu Lab A1
        </h2>
        <span className="chip">pen holder v4 · {pen.label}</span>
      </div>

      <div className="admin-previews">
        <figure>
          <figcaption>What the customer saw</figcaption>
          <PaperSurface format={order.format} look={order.look} items={order.items} width={order.format === 'card' ? 300 : 240} recipient={recipient} />
        </figure>
        <figure>
          <figcaption>What the pen draws</figcaption>
          <PlotPreview plot={plot} width={order.format === 'card' ? 300 : 240} color={pen.color} line={pen.width} />
        </figure>
      </div>

      {plot.warnings.length > 0 && (
        <ul className="admin-warnings">
          {plot.warnings.map((w) => (
            <li key={w} className="notice">
              <UiIcon name="alert" size={16} /> {w}
            </li>
          ))}
        </ul>
      )}

      <dl className="admin-stats">
        <div>
          <dt>Strokes</dt>
          <dd>{stats.lifts}</dd>
        </div>
        <div>
          <dt>Ink line</dt>
          <dd>{(stats.draw / 1000).toFixed(1)} m</dd>
        </div>
        <div>
          <dt>Time per sheet</dt>
          <dd>≈ {minutes(seconds)}</dd>
        </div>
      </dl>

      <div className="admin-form">
        <div className="field">
          <label htmlFor="ms-font">Pen font</label>
          <select id="ms-font" className="input" value={font} onChange={(e) => setFont(e.target.value as PenFont)}>
            {letters > 0 && <option value="customer">Customer’s own handwriting ({letters} letters written)</option>}
            {(Object.keys(STROKE_FONTS) as StrokeFontKey[]).map((k) => (
              <option key={k} value={k}>
                {STROKE_FONTS[k].label}
                {k === HAND_TO_STROKE[order.look.hand] ? ` · stands in for ${HANDS[order.look.hand].short}` : ''}
              </option>
            ))}
          </select>
        </div>
        {bulk && (
          <label className="check">
            <input type="checkbox" checked={allSheets} onChange={(e) => setAllSheets(e.target.checked)} />
            <span>
              G-code for all {order.recipients.length} cards, pausing for a fresh sheet between each
            </span>
          </label>
        )}
        {order.mode === 'copies' && (
          <NumField label={`Sheets in one G-code file (of ${order.count})`} value={sheetCount} onChange={(v) => setSheetCount(Math.max(1, Math.min(order.count, Math.round(v) || 1)))} />
        )}
      </div>

      <details className="admin-settings">
        <summary>Printer & pen settings</summary>
        <p className="muted small">
          Saved in this browser. The holder is rigid, so heights come from how far the pen tip sits below the nozzle plus the paper thickness. On this {F.label} paper the tip touches at Z {z.touch.toFixed(2)}, draws at Z {z.down.toFixed(2)} and travels at Z {z.up.toFixed(2)}. Bed is {BED.w} × {BED.h} mm.
        </p>
        <div className="admin-grid">
          <NumField label={`${F.label} paper, front-left corner X`} unit="mm" value={paper.x} onChange={(x) => setPaper({ x })} />
          <NumField label={`${F.label} paper, front-left corner Y`} unit="mm" value={paper.y} onChange={(y) => setPaper({ y })} />
          <NumField label="Pen offset X (nozzle − pen)" unit="mm" step={0.1} value={settings.penOffsetX} onChange={set('penOffsetX')} />
          <NumField label="Pen offset Y (nozzle − pen)" unit="mm" step={0.1} value={settings.penOffsetY} onChange={set('penOffsetY')} />
          <NumField label={`${F.label} paper thickness`} unit="mm" step={0.05} value={paper.thickness} onChange={(thickness) => setPaper({ thickness })} />
          <NumField label="Pen tip below nozzle" unit="mm" step={0.1} value={settings.penDepth} onChange={set('penDepth')} />
          <NumField label="Press (past first touch)" unit="mm" step={0.1} value={settings.press} onChange={set('press')} />
          <NumField label="Lift while travelling" unit="mm" step={0.5} value={settings.lift} onChange={set('lift')} />
          <NumField label="Drawing speed" unit="mm/s" value={settings.drawSpeed} onChange={set('drawSpeed')} />
          <NumField label="Travel speed" unit="mm/s" value={settings.travelSpeed} onChange={set('travelSpeed')} />
          <NumField label="Z speed" unit="mm/s" value={settings.zSpeed} onChange={set('zSpeed')} />
          <NumField label="STL line width" unit="mm" step={0.05} value={settings.stlWidth} onChange={set('stlWidth')} />
        </div>
        <label className="check">
          <input type="checkbox" checked={settings.pauseToLowerPen} onChange={(e) => set('pauseToLowerPen')(e.target.checked)} />
          <span>Pause after homing so I can drop the pen (start with it parked: the nozzle probes the bed while homing)</span>
        </label>
        <div className="admin-grid">
          <NumField label="Timed pauses (0 = wait for Resume)" unit="s" step={10} value={settings.pauseSeconds} onChange={(v) => set('pauseSeconds')(Math.max(0, v || 0))} />
        </div>
        <p className="muted small">
          {settings.pauseSeconds > 0
            ? `Each pause is a ${Math.round(settings.pauseSeconds)} s wait, then the printer carries on by itself. The nozzle stays cold.`
            : 'The printer’s own pause warms the nozzle to 90 °C (careful when fitting the pen). Resume then continues right away instead of waiting for the nozzle to cool. Set a time here to skip the heating.'}
        </p>
        <label className="check">
          <input type="checkbox" checked={settings.levelBed} onChange={(e) => set('levelBed')(e.target.checked)} />
          <span>Level the plate under the paper before drawing (G29, about a minute, before the pen goes in). The pen then follows the plate’s own unevenness.</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.outline} onChange={(e) => set('outline')(e.target.checked)} />
          <span>
            Also draw an alignment frame {OUTLINE_INSET} mm inside the paper edges. Run it once on scrap paper (A5 is easiest): if the left gap measures 12 mm, add −2 to pen offset X; if the front gap (paper edge nearest you) measures 8 mm, add +2 to pen offset Y.
          </span>
        </label>
        <button type="button" className="btn btn-ghost" onClick={() => setSettings(DEFAULT_SETTINGS)}>
          Reset to defaults
        </button>
      </details>

      {offBed && (
        <p className="notice">
          <UiIcon name="alert" size={16} /> Some pen moves leave the {BED.w} × {BED.h} mm plate. Move the paper (or the pen offset) in the settings.
        </p>
      )}

      <div className="admin-actions">
        <button type="button" className="btn btn-primary" onClick={exportGcode} disabled={!plot.strokes.length}>
          <UiIcon name="download" /> G-code for the A1
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => download('pen-height-test-a5.gcode', toHeightTest(settings), 'text/plain')}>
          <UiIcon name="download" /> Pen-height test (A5)
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => download(`${base}.stl`, toStl(plot, settings), 'model/stl')} disabled={!plot.strokes.length}>
          <UiIcon name="download" /> STL
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => download(`${base}.svg`, toSvg(plot, pen.color, pen.width), 'image/svg+xml')} disabled={!plot.strokes.length}>
          <UiIcon name="download" /> SVG
        </button>
      </div>

      <div className="admin-howto">
        <div>
          <h3>G-code (straight to the printer)</h3>
          <ol>
            <li>
              {order.format === 'a4'
                ? 'Put one edge bar on the plate’s left edge and the A4 front stop on its front edge. Slide the A4 sheet against the bar and the stop (it hangs over the front), hold it down with magnets right at the edges, then take the jig parts off. The pen stays 10 mm from the edges.'
                : `Put the two edge bars on the plate’s left and front edges, slide the ${F.label} ${order.format === 'card' ? 'card' : 'sheet'} into the corner their fences make, hold it down with magnets right at the edges, then take the bars off. The pen stays 10 mm from the edges.`}{' '}
              <span className="muted">
                (Front-left corner at X {paper.x} / Y {paper.y}; jig in <code>hardware/paper-jig</code>.)
              </span>
            </li>
            <li>Park the pen (push it up, park pin in), then start the file (copy it to the SD card, or Bambu Studio: File → Import → G-code, then Print).</li>
            <li>When the printer pauses after homing, pull the park pin so the pen drops (tip {settings.penDepth} mm below the nozzle){settings.pauseSeconds > 0 ? ` within ${Math.round(settings.pauseSeconds)} s; the printer carries on by itself` : ' and press Resume'}. When it’s done, push the pen up and put the pin back.</li>
            <li>
              Pen height: fit the pen once with the nozzle at Z {settings.penDepth} and the tip resting on the plate, then (only if lines look off) run the pen-height test on an A5 sheet. It draws {HEIGHT_TEST.rows} lines, stepping the pen {HEIGHT_TEST.step} mm lower per row, from {HEIGHT_TEST.top} mm above where the tip should touch to {((HEIGHT_TEST.rows - 1) * HEIGHT_TEST.step - HEIGHT_TEST.top).toFixed(1)} mm below it. Row n is n cm below the top edge. You can stop the print once the lines get clearly thicker, so the tip isn’t pushed further. Then pick the row that looks best (even from start to end, not squashed):
              <HeightFromTest settings={settings} onApply={(penDepth) => setSettings((s) => ({ ...s, penDepth }))} />
            </li>
          </ol>
        </div>
        <div>
          <h3>STL (spring-loaded holders only)</h3>
          <ol>
            <li>Not for the rigid pen plotter v1: a slicer draws at 0.2 mm and would push the pen {settings.penDepth} mm into the bed. Use the G-code.</li>
            <li>With a spring-loaded holder, slice it with that holder’s profile, e.g. TeQiller’s “A1 Plotter Writing Settings”.</li>
            <li>Import the STL and set its position to {placement ? `X ${placement.x} / Y ${placement.y}` : '—'} (bounding-box centre, pen offset included).</li>
            <li>Slice and print as the project describes.</li>
          </ol>
        </div>
      </div>
    </section>
  );
}

export default function Admin() {
  const [orders, setOrders] = useState<StoredOrder[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [recipientIdx, setRecipientIdx] = useState(0);
  const [onServer, setOnServer] = useState(false);
  const [locked, setLocked] = useState(false);
  const [triedPassword, setTriedPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const last = useRef('');
  const order = orders.find((o) => o.number === selected) ?? null;

  useEffect(() => setRecipientIdx(0), [selected]);

  /** Runs a load or change and shows the resulting list. */
  const run = useCallback(async (job: () => Promise<StoredOrder[]>) => {
    try {
      const list = await job();
      setLocked(false);
      setProblem('');
      // Polling returns the same list most of the time; keep the old one so the pen preview isn't rebuilt.
      const text = JSON.stringify(list);
      if (text === last.current) return;
      last.current = text;
      setOrders(list);
      setSelected((s) => (s && list.some((o) => o.number === s) ? s : (list[0]?.number ?? null)));
    } catch (e) {
      if (e instanceof NeedsPassword) setLocked(true);
      else setProblem('The order server isn’t answering. Orders shown may be out of date.');
    }
  }, []);

  useEffect(() => {
    hasServer().then(setOnServer);
    run(loadOrders);
  }, [run]);

  // New orders show up when this tab regains focus; with the server also every few seconds,
  // so orders placed on other devices appear during a demo.
  useEffect(() => {
    if (locked) return;
    const refresh = () => run(loadOrders);
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    const timer = onServer ? window.setInterval(refresh, 5000) : undefined;
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      window.clearInterval(timer);
    };
  }, [run, onServer, locked]);

  const setStatus = (status: OrderStatus) => order && run(() => updateOrder(order.number, { status }));
  const remove = () => {
    if (!order || !window.confirm(`Delete order ${order.number}? This can’t be undone.`)) return;
    run(() => deleteOrder(order.number));
  };
  const unlock = (e: FormEvent) => {
    e.preventDefault();
    setAdminPassword(password);
    setTriedPassword(true);
    run(loadOrders);
  };

  if (locked) {
    return (
      <div className="page admin">
        <div className="container admin-login">
          <form className="panel" onSubmit={unlock}>
            <img src={logo} alt="plotter" className="logo" />
            <h1 className="panel-title">Admin · Orders</h1>
            <label htmlFor="admin-password">Password</label>
            <input id="admin-password" type="password" className="input" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            {triedPassword && (
              <p className="field-error" role="alert">
                That password is wrong.
              </p>
            )}
            <button type="submit" className="btn btn-primary btn-block">
              Show orders
            </button>
            <a href="#/" className="btn-link">
              Back to the shop
            </a>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="page admin">
      <header className="header">
        <div className="container header-inner">
          <a href="#/" className="logo-btn" aria-label="plotter, back to the shop">
            <img src={logo} alt="plotter" className="logo" />
          </a>
          <span className="admin-title">Admin · Orders</span>
          <div className="header-right">
            <span className="proto-pill">{onServer ? 'Orders are stored on the server' : 'Orders are stored in this browser only'}</span>
            <a href="#/" className="btn btn-ghost">
              <UiIcon name="arrowLeft" /> Back to the shop
            </a>
          </div>
        </div>
      </header>

      <div className="container admin-wrap">
        <aside className="admin-list" aria-label="Orders">
          <div className="admin-list-head">
            <h1 className="panel-title">Orders ({orders.length})</h1>
            <button type="button" className="btn btn-ghost" onClick={() => run(restoreDemoOrders)}>
              Restore demo orders
            </button>
          </div>
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
          {orders.length === 0 && <p className="empty-note">No orders yet. Place one in the shop and it shows up here.</p>}
          <ul>
            {orders.map((o) => (
              <li key={o.number}>
                <button type="button" className={`admin-row${o.number === selected ? ' is-active' : ''}`} onClick={() => setSelected(o.number)} aria-current={o.number === selected ? 'true' : undefined}>
                  <span className="admin-row-top">
                    <strong>{o.number}</strong>
                    <span className={`chip status-${o.status}`}>{STATUS_LABEL[o.status]}</span>
                  </span>
                  <span>
                    {o.customer.name}
                    {o.customer.company ? ` · ${o.customer.company}` : ''}
                  </span>
                  <span className="muted small">
                    {MODE_LABEL[o.mode]} · {o.count} × {FORMATS[o.format].label} · {when(o.placedAt)}
                    {o.demo ? ' · demo' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {order ? (
          <div className="admin-detail">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title">Order {order.number}</h2>
                  <p className="muted small">
                    Placed {when(order.placedAt)}
                    {order.demo ? ' · demo order' : ''}
                  </p>
                </div>
                <div className="admin-head-actions">
                  <label className="sr-only" htmlFor="order-status">
                    Status
                  </label>
                  <select id="order-status" className="input" value={order.status} onChange={(e) => setStatus(e.target.value as OrderStatus)}>
                    {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-ghost btn-danger" onClick={remove}>
                    <UiIcon name="trash" /> Delete
                  </button>
                </div>
              </div>
              <div className="admin-facts">
                <dl>
                  <dt>Customer</dt>
                  <dd>
                    {order.customer.name}
                    {order.customer.company && <br />}
                    {order.customer.company}
                    <br />
                    {order.customer.street}
                    <br />
                    {order.customer.plz} {order.customer.city}, {order.customer.country}
                    <br />
                    <a href={`mailto:${order.email}`}>{order.email}</a>
                  </dd>
                </dl>
                <dl>
                  <dt>Order</dt>
                  <dd>
                    {MODE_LABEL[order.mode]} · {order.count} × {FORMATS[order.format].label}
                    <br />
                    {HANDS[order.look.hand].short}
                    {order.look.hand === 'own' && ` (${writtenCount(order.look.handwriting) || 'no'} letters written)`} · {penOf(order.look.ink).label}
                    <br />
                    {order.envelope ? 'With envelopes' : 'No envelopes'} · {order.direct ? 'sent to each recipient' : 'delivered to the customer'}
                    {order.express ? ' · express' : ''}
                    <br />
                    <strong>{chf(order.total)}</strong>
                  </dd>
                </dl>
              </div>
              {order.mode === 'bulk' && order.recipients.length > 0 && (
                <div className="admin-recipient">
                  <button type="button" className="icon-btn" aria-label="Previous recipient" disabled={recipientIdx === 0} onClick={() => setRecipientIdx((i) => i - 1)}>
                    <UiIcon name="chevronLeft" />
                  </button>
                  <label className="sr-only" htmlFor="admin-recipient">
                    Recipient
                  </label>
                  <select id="admin-recipient" className="input" value={recipientIdx} onChange={(e) => setRecipientIdx(Number(e.target.value))}>
                    {order.recipients.map((r, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {fullName(r)} · {r.street}, {r.plz} {r.city}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="icon-btn" aria-label="Next recipient" disabled={recipientIdx >= order.recipients.length - 1} onClick={() => setRecipientIdx((i) => i + 1)}>
                    <UiIcon name="chevronRight" />
                  </button>
                </div>
              )}
            </section>
            <ExportPanel order={order} recipientIdx={recipientIdx} />
          </div>
        ) : (
          <p className="empty-note">Pick an order on the left.</p>
        )}
      </div>
    </div>
  );
}
