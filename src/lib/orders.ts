// There is no backend yet, so placed orders live in this browser's localStorage.
// (Cookies hold only ~4 KB, too little for a design.) The admin page reads them from here.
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
      look: { hand: 'jamie', ink: 'charcoal' },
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
      look: { hand: 'noah', ink: 'sepia' },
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
      look: { hand: 'noah', ink: 'blue' },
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
      look: { hand: 'lea', ink: 'blue' },
      items: defaultItems('a5', 'bulk'),
      recipients: SAMPLE_RECIPIENTS.map((r) => ({ ...r })),
      envelope: true,
      demo: true,
    },
  ];
}

function write(orders: StoredOrder[]) {
  localStorage.setItem(KEY, JSON.stringify(orders));
}

/** All orders, newest first. Seeds the demo orders the first time. */
export function loadOrders(): StoredOrder[] {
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

/** Save a new order. Returns false if the browser refused (storage full or blocked). */
export function saveOrder(order: StoredOrder): boolean {
  const list = loadOrders().filter((o) => o.number !== order.number);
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

export function updateOrder(number: string, patch: Partial<StoredOrder>): StoredOrder[] {
  const list = loadOrders().map((o) => (o.number === number ? { ...o, ...patch } : o));
  try {
    write(list);
  } catch {
    /* storage blocked: keep the change for this session only */
  }
  return list;
}

export function deleteOrder(number: string): StoredOrder[] {
  const list = loadOrders().filter((o) => o.number !== number);
  try {
    write(list);
  } catch {
    /* ignore */
  }
  return list;
}

/** Put the demo orders back, keeping real ones. */
export function restoreDemoOrders(): StoredOrder[] {
  const real = loadOrders().filter((o) => !o.demo);
  const list = [...real, ...demoOrders()].sort((a, b) => b.placedAt - a.placedAt);
  try {
    write(list);
  } catch {
    /* ignore */
  }
  return list;
}
