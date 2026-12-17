// Where placed orders live. When the shop runs on our order server (Docker image, see
// server/server.mjs) they go there, so the admin page sees orders from every device.
// Without it (GitHub Pages, `npm run dev`) they stay in this browser's localStorage, as before.
// (Cookies hold only ~4 KB, too little for a design.)
import { defaultItems } from '../data/defaults';
import { SAMPLE_RECIPIENTS } from '../data/sample';
import { singleQuote } from './pricing';
import type { FormatKey, Item, Look, PlacedOrder, Recipient } from '../types';

export type OrderStatus = 'new' | 'plotting' | 'done';

export interface Customer {
  name: string;
  company: string;
  street: string;
  plz: string;
  city: string;
  country: string;
}

export interface StoredOrder extends PlacedOrder {
  status: OrderStatus;
  customer: Customer;
  format: FormatKey;
  look: Look;
  items: Item[];
  /** Bulk orders: one card per recipient. */
  recipients: Recipient[];
  envelope: boolean;
  /** Seeded example order, not placed by a customer. */
  demo?: boolean;
}

export const STATUS_LABEL: Record<OrderStatus, string> = { new: 'New', plotting: 'Plotting', done: 'Done' };

const KEY = 'plotter.orders.v1';

const HOUR = 3600_000;

function demoOrders(): StoredOrder[] {
  const now = Date.now();
  return [
    {
      number: 'PL-2612-4817',
      mode: 'single',
      firstName: 'Jamie',
      email: 'jamie.park@email.com',
      count: 1,
      total: 4.5,
      direct: true,
      express: false,
      placedAt: now - 3 * HOUR,
      status: 'new',
      customer: { name: 'Jamie Park', company: '', street: 'Müllerstrasse 32a', plz: '8570', city: 'Weinfelden', country: 'Switzerland' },
      format: 'a5',
      look: { hand: 'jamie', ink: 'stabilo88' },
      items: defaultItems('a5', 'single'),
      recipients: [],
      envelope: true,
      demo: true,
    },
    {
      number: 'PL-2612-4809',
      mode: 'single',
      firstName: 'Nina',
      email: 'nina.brunner@email.ch',
      count: 1,
      total: singleQuote('a4', 'noah', 1, true, 'standard').total,
      direct: true,
      express: false,
      placedAt: now - 7 * HOUR,
      status: 'new',
      customer: { name: 'Nina Brunner', company: '', street: 'Rosenweg 12', plz: '9500', city: 'Wil', country: 'Switzerland' },
      format: 'a4',
      look: { hand: 'noah', ink: 'fcF' },
      items: defaultItems('a4', 'single'),
      recipients: [],
      envelope: true,
      demo: true,
    },
    {
      number: 'PL-2611-4803',
      mode: 'copies',
      firstName: 'Lena',
      email: 'lena@kellerflorals.ch',
      count: 100,
      total: 98,
      direct: false,
      express: false,
      placedAt: now - 26 * HOUR,
      status: 'plotting',
      customer: { name: 'Lena Keller', company: 'Keller Florals', street: 'Bahnhofstrasse 1', plz: '9000', city: 'St. Gallen', country: 'Switzerland' },
      format: 'card',
      look: { hand: 'noah', ink: 'fcS' },
      items: defaultItems('card', 'copies'),
      recipients: [],
      envelope: false,
      demo: true,
    },
    {
      number: 'PL-2611-4790',
      mode: 'bulk',
      firstName: 'Sandra',
      email: 's.meier@muster-ag.ch',
      count: SAMPLE_RECIPIENTS.length,
      total: 61.4,
      direct: true,
      express: false,
      placedAt: now - 50 * HOUR,
      status: 'new',
      customer: { name: 'Sandra Meier', company: 'Muster AG', street: 'Industriestrasse 4', plz: '8500', city: 'Frauenfeld', country: 'Switzerland' },
      format: 'a5',
      look: { hand: 'lea', ink: 'stabilo88' },
      items: defaultItems('a5', 'bulk'),
      recipients: SAMPLE_RECIPIENTS.map((r) => ({ ...r })),
      envelope: true,
      demo: true,
    },
  ];
}

// --- Browser storage (no server). ---

function write(orders: StoredOrder[]) {
  localStorage.setItem(KEY, JSON.stringify(orders));
}

function localLoad(): StoredOrder[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw == null) {
      const seeded = demoOrders();
      write(seeded);
      return seeded;
    }
    const list = JSON.parse(raw) as StoredOrder[];
    return Array.isArray(list) ? list.sort((a, b) => b.placedAt - a.placedAt) : [];
  } catch {
    return demoOrders();
  }
}

function localSave(order: StoredOrder): boolean {
  const list = localLoad().filter((o) => o.number !== order.number);
  try {
    write([order, ...list]);
    return true;
  } catch {
    // Uploaded photos are data URLs and can fill the ~5 MB quota; keep the order without them.
    try {
      write([{ ...order, items: order.items.filter((i) => i.kind !== 'image') }, ...list]);
      return true;
    } catch {
      return false;
    }
  }
}

function localWrite(list: StoredOrder[]): StoredOrder[] {
  try {
    write(list);
  } catch {
    /* storage blocked: keep the change for this session only */
  }
  return list;
}

// --- Order server. ---

const TOKEN_KEY = 'plotter.admin.password';

/** The admin password was missing or wrong. */
export class NeedsPassword extends Error {}

/** The order number is taken; pick another one. */
export class NumberTaken extends Error {}

let server: Promise<boolean> | null = null;

/** True when the shop is served by the order server. Asked once per page load. */
export function hasServer(): Promise<boolean> {
  // Relative URL: on GitHub Pages this asks /plotter-web-shop/api/health, which doesn't exist.
  server ??= fetch('api/health', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => j?.ok === true)
    .catch(() => false);
  return server;
}

export function setAdminPassword(password: string) {
  sessionStorage.setItem(TOKEN_KEY, password);
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const password = sessionStorage.getItem(TOKEN_KEY);
  const r = await fetch(`api/${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(password ? { authorization: `Bearer ${password}` } : {}) },
  });
  if (r.status === 401) throw new NeedsPassword();
  if (r.status === 409) throw new NumberTaken();
  if (!r.ok) throw new Error(`Server answered ${r.status}`);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

// --- What the pages use. ---

/** All orders, newest first. In the browser, seeds the demo orders the first time. */
export async function loadOrders(): Promise<StoredOrder[]> {
  if (!(await hasServer())) return localLoad();
  return api<StoredOrder[]>('orders');
}

/** Save a new order. Throws NumberTaken if the server already has that number; false if it couldn't be saved. */
export async function saveOrder(order: StoredOrder): Promise<boolean> {
  if (!(await hasServer())) return localSave(order);
  try {
    await api('orders', { method: 'POST', body: JSON.stringify(order) });
    return true;
  } catch (e) {
    if (e instanceof NumberTaken) throw e;
    return false;
  }
}

export async function updateOrder(number: string, patch: Partial<StoredOrder>): Promise<StoredOrder[]> {
  if (!(await hasServer())) return localWrite(localLoad().map((o) => (o.number === number ? { ...o, ...patch } : o)));
  await api(`orders/${encodeURIComponent(number)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  return loadOrders();
}

export async function deleteOrder(number: string): Promise<StoredOrder[]> {
  if (!(await hasServer())) return localWrite(localLoad().filter((o) => o.number !== number));
  await api(`orders/${encodeURIComponent(number)}`, { method: 'DELETE' });
  return loadOrders();
}

/** Put the demo orders back, keeping real ones. */
export async function restoreDemoOrders(): Promise<StoredOrder[]> {
  if (!(await hasServer())) {
    const real = localLoad().filter((o) => !o.demo);
    return localWrite([...real, ...demoOrders()].sort((a, b) => b.placedAt - a.placedAt));
  }
  for (const o of demoOrders()) await api(`orders/${o.number}`, { method: 'PUT', body: JSON.stringify(o) });
  return loadOrders();
}
