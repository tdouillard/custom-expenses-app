import { round } from './logic.js';
import { DELIVERY_STEPS, isDelivered } from './expenses.js';

/* Gift-exchange events: every person on the event's recipient list should receive at least one gift,
   and every gift is an expense whose `recipient` is that person. */

export const isGiftEvent = (state, name) => state.events.find((e) => e.name === name)?.type === 'gifts';

/* Expenses that count as gifts in an event: those with a recipient or a delivery step. */
export const giftsOf = (state, event) => state.expenses.filter((e) => e.event === event && (e.recipient || (e.delivery && e.delivery !== 'none')));

/* Filters: all; unpaid; undelivered; todo (not ordered yet). */
const FILTERS = {
  all: () => true,
  unpaid: (g) => !!g.due,
  undelivered: (g) => !isDelivered(g),
  todo: (g) => g.delivery === 'todo',
};
export const GIFT_FILTERS = Object.keys(FILTERS);

/* Everything the Gifts board shows for one event: summary figures, one entry per recipient
   (recipient list first, then people only found on gifts) and the gifts nobody is assigned to.
   `filter` ('all' | 'unpaid' | 'undelivered' | 'todo') hides non-matching gifts and recipients without a match
   (for 'todo', recipients with no gift at all are kept, so the organiser sees who is uncovered).
   `me` (the signed-in member) gets no card: nobody sees their own gifts. */
export function giftBoard(state, event, filter = 'all', me = '') {
  const ev = state.events.find((e) => e.name === event);
  const listed = (ev?.recipients || []).filter((r) => r !== me);
  const gifts = giftsOf(state, event);
  const match = FILTERS[filter] || FILTERS.all;
  const sum = (list) => round(list.reduce((t, g) => t + g.amount, 0));
  const extra = [...new Set(gifts.map((g) => g.recipient).filter((r) => r && r !== me && !listed.includes(r)))];

  const people = [...listed, ...extra].map((name) => {
    const all = gifts.filter((g) => g.recipient === name);
    const left = all.filter((g) => !isDelivered(g)).length;
    return {
      name,
      listed: listed.includes(name),
      gifts: all.filter(match),
      count: all.length,
      total: sum(all),
      left,
      toOrder: all.filter((g) => g.delivery === 'todo').length,
      status: !all.length ? 'none' : left ? 'pending' : 'done',
    };
  }).filter((p) => filter === 'all' || p.gifts.length || (filter === 'todo' && !p.count));

  const budget = sum(gifts);
  const unpaid = sum(gifts.filter((g) => g.due));
  const delivered = gifts.filter(isDelivered).length;
  const toOrder = gifts.filter((g) => g.delivery === 'todo');
  const payerNames = [...new Set(toOrder.map((g) => g.paidBy || ''))];
  const toOrderBy = payerNames.map((name) => {
    const mine = toOrder.filter((g) => (g.paidBy || '') === name);
    return { name, amount: sum(mine), count: mine.length };
  }).sort((a, b) => (a.name === '') - (b.name === '') || b.amount - a.amount || a.name.localeCompare(b.name));
  const covered = listed.filter((r) => gifts.some((g) => g.recipient === r)).length;
  return {
    people,
    unassigned: gifts.filter((g) => !g.recipient && match(g)),
    stats: {
      recipients: listed.length,
      covered,
      uncovered: listed.length - covered,
      gifts: gifts.length,
      budget,
      paid: round(budget - unpaid),
      unpaid,
      unpaidCount: gifts.filter((g) => g.due).length,
      delivered,
      undelivered: gifts.length - delivered,
      toOrder: toOrder.length,
      toOrderAmount: sum(toOrder),
      /* Who buys the gifts still to order: one entry per paidBy ('' = no buyer chosen, sorted last). */
      toOrderBy,
    },
  };
}

/* Moves a gift to the next delivery step (To order → Ordered → Received → Given). */
export function advanceDelivery(state, id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return {};
  const i = DELIVERY_STEPS.indexOf(e.delivery);
  e.delivery = DELIVERY_STEPS[Math.min(i + 1, DELIVERY_STEPS.length - 1)] || DELIVERY_STEPS[0];
  return {};
}

export function markPaid(state, id) {
  const e = state.expenses.find((x) => x.id === id);
  if (e) e.due = false;
  return {};
}
