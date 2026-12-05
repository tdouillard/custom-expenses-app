import { norm } from './format.js';
import { deliveryFromOrder } from './expenses.js';

export const emptyState = () => ({ members: [], events: [], expenses: [], settlements: [], memberUsers: {} });

/* Accepts older shapes (events as plain strings, missing dates/settlements) and returns a complete state.
   `memberUsers` maps a member name to the id of the user it stands for. */
export function normalizeState(raw) {
  const state = { ...emptyState(), ...(raw || {}) };
  state.members = [...state.members];
  state.memberUsers = { ...state.memberUsers };
  state.events = state.events.map((ev) => (typeof ev === 'string'
    ? { name: ev, date: '', type: 'regular', recipients: [...new Set(state.expenses.filter((x) => x.event === ev && x.recipient).map((x) => x.recipient))] }
    : { date: '', recipients: [], ...ev, type: ['gifts', 'anniversary'].includes(ev.type) ? ev.type : 'regular' }));
  /* Expenses: optional date, and a delivery step instead of the former order status. */
  state.expenses = state.expenses.map((x) => {
    const { order, ...e } = x;
    const isGiftEvent = state.events.some((ev) => ev.name === e.event && ev.type === 'gifts');
    return { date: '', ...e, delivery: e.delivery || deliveryFromOrder({ ...e, order }, isGiftEvent) };
  });
  /* Settlements: optional event and note. */
  state.settlements = state.settlements.map((x) => ({ date: '', event: '', note: '', ...x }));
  return state;
}

const NO_DATE = '9999-12-31';
export const byEventDate = (a, b) => (a.date || NO_DATE).localeCompare(b.date || NO_DATE);

export const findEvent = (state, name) => state.events.find((e) => norm(e.name) === norm(name));

/* Unique event names, earliest event first (undated last). */
export const eventNames = (state) => [...new Set([...state.events].sort(byEventDate).map((e) => e.name))];

export const eventDate = (state, name) => findEvent(state, name)?.date || '';
