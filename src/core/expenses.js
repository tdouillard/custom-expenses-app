import { locale } from './i18n.js';
import { eventDate } from './state.js';

/* Delivery of what was bought: 'none' when nothing has to be delivered, then the four gift steps. */
export const DELIVERY = {
  none: { label: 'delivery.none', tag: 'flat' },
  todo: { label: 'delivery.todo', tag: 'warn' },
  ordered: { label: 'delivery.ordered', tag: 'accent' },
  received: { label: 'delivery.received', tag: 'ok' },
  given: { label: 'delivery.given', tag: 'ok' },
};
export const DELIVERY_ORDER = Object.keys(DELIVERY);
export const DELIVERY_STEPS = ['todo', 'ordered', 'received', 'given'];
/* Translation key of the button that moves a gift to the next step. */
export const NEXT_DELIVERY_LABEL = { todo: 'gifts.markOrdered', ordered: 'gifts.markReceived', received: 'gifts.markGiven' };
export const PAYMENT = {
  due: { label: 'payment.due', tag: 'bad' },
  paid: { label: 'payment.paid', tag: 'ok' },
};

const toOptions = (map) => Object.entries(map).map(([value, { label }]) => ({ value, label }));
export const DELIVERY_OPTIONS = toOptions(DELIVERY);
export const PAYMENT_OPTIONS = toOptions(PAYMENT);

export const deliveryInfo = (delivery) => DELIVERY[delivery] || DELIVERY.none;
export const paymentInfo = (e) => (e.due ? PAYMENT.due : PAYMENT.paid);
export const isDelivered = (e) => e.delivery === 'received' || e.delivery === 'given';
export const awaitingDelivery = (e) => e.delivery === 'todo' || e.delivery === 'ordered';
/* Position of the gift in the four delivery steps (-1 when it has none). */
export const deliveryStep = (e) => DELIVERY_STEPS.indexOf(e.delivery);

/* Older data stored an order status instead of a delivery step: waiting → ordered, sent → received,
   "not needed" → todo for a gift in a gift event, none otherwise. */
export function deliveryFromOrder(e, isGiftEvent = false) {
  if (e.order === 'waiting') return 'ordered';
  if (e.order === 'sent') return 'received';
  return e.recipient && isGiftEvent ? 'todo' : 'none';
}

/* Row status: orange = delivery pending, else red = unpaid, else green. */
export const rowStatus = (e) => (awaitingDelivery(e) ? 'row-warn' : e.due ? 'row-due' : 'row-paid');

const NO_DATE = '9999-12-31';

const MATCHERS = {
  event: (e, v) => v.includes(e.event),
  recipient: (e, v) => e.recipient === v,
  paidBy: (e, v) => e.paidBy === v,
  due: (e, v) => (v === 'due') === !!e.due,
  delivery: (e, v) => (e.delivery || 'none') === v,
  person: (e, v) => e.paidBy === v || (e.split?.[v] || 0) > 0,
};

const byText = (a, b) => String(a || '').localeCompare(String(b || ''), locale(), { sensitivity: 'base', numeric: true });
const byEvent = (state) => (a, b) => (eventDate(state, a.event) || NO_DATE).localeCompare(eventDate(state, b.event) || NO_DATE) || byText(a.event, b.event);
const count = (e) => Object.values(e.split || {}).filter((v) => v > 0).length;

/* One comparator per sortable key. */
const SORTERS = {
  label: (a, b) => byText(a.label, b.label),
  event: (a, b, state) => byEvent(state)(a, b),
  recipient: (a, b) => byText(a.recipient, b.recipient),
  paidBy: (a, b) => byText(a.paidBy, b.paidBy),
  amount: (a, b) => a.amount - b.amount,
  split: (a, b) => count(a) - count(b),
  comment: (a, b) => byText(a.comment, b.comment),
  due: (a, b) => Number(!!b.due) - Number(!!a.due),
  delivery: (a, b) => DELIVERY_ORDER.indexOf(a.delivery || 'none') - DELIVERY_ORDER.indexOf(b.delivery || 'none'),
  date: (a, b) => (a.date || '').localeCompare(b.date || ''),
};
const TEXT_KEYS = ['label', 'recipient', 'paidBy', 'comment'];

/* Expenses matching every non-empty filter (event takes a list of event names), ordered by `sort` ({ key, dir: 'asc' | 'desc' });
   by event date (then name) by default. Empty text values always come last. */
export function filterExpenses(state, filters = {}, sort = null) {
  const active = Object.entries(filters).filter(([k, v]) => (Array.isArray(v) ? v.length : v) && MATCHERS[k]);
  const { key, dir } = SORTERS[sort?.key] ? sort : { key: 'event', dir: 'asc' };
  const sign = dir === 'desc' ? -1 : 1;
  const empty = (e) => TEXT_KEYS.includes(key) && !e[key];
  return state.expenses
    .filter((e) => active.every(([k, v]) => MATCHERS[k](e, v)))
    .sort((a, b) => {
      if (empty(a) !== empty(b)) return empty(a) ? 1 : -1;
      return sign * SORTERS[key](a, b, state) || byEvent(state)(a, b);
    });
}

export const sumAmounts = (list) => Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;

export const participants = (e, members) => members.filter((m) => (e.split?.[m] || 0) > 0);

/* What `me` (the member linked to the signed-in user, '' when none) may see, mirroring the row policies in supabase/schema.sql:
   never a gift for `me`, expenses `me` paid for or shares, payments to or from `me`, and expenses `userId` created. */
export function visibleTo(state, me = '', userId = '') {
  if (!me) return { ...state, expenses: [], settlements: [] };
  const takesPart = (e) => e.paidBy === me || (e.split?.[me] || 0) > 0 || (!!userId && e.createdBy === userId);
  return {
    ...state,
    expenses: state.expenses.filter((e) => e.recipient !== me && takesPart(e)),
    settlements: state.settlements.filter((s) => s.from === me || s.to === me),
  };
}

export const newId = () => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
