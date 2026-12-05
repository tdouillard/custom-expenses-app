import { round, splitEqually } from './logic.js';
import { eventNames, findEvent } from './state.js';
import { parseList } from './format.js';
import { newId } from './expenses.js';
import { today } from './settlements.js';
import { locale, t } from './i18n.js';

export const NEW_EVENT = '__new__';

const isGift = (state, name) => findEvent(state, name)?.type === 'gifts';

/* Form for an existing expense, or a new one. `defaults` pre-fills a new expense: { event, recipient, paidBy }. */
export function formFromExpense(state, e = null, defaults = {}) {
  const on = e ? Object.keys(e.split || {}).filter((m) => e.split[m] > 0) : state.members;
  const event = e?.event ?? (defaults.event && findEvent(state, defaults.event) ? defaults.event : (eventNames(state)[0] ?? NEW_EVENT));
  const form = {
    id: e?.id ?? null,
    label: e?.label ?? '',
    event,
    date: e ? (e.date || '') : today(),
    newEvent: { name: '', date: '', people: '' },
    recipient: e?.recipient ?? defaults.recipient ?? '',
    paidBy: e?.paidBy ?? (state.members.includes(defaults.paidBy) ? defaults.paidBy : state.members[0] ?? ''),
    amount: e?.amount ?? '',
    due: !!e?.due,
    delivery: e?.delivery ?? (isGift(state, event) ? 'todo' : 'none'),
    comment: e?.comment ?? '',
    mode: e && !isEqualSplit(e) ? 'custom' : 'equal',
    split: Object.fromEntries(state.members.map((m) => [m, { on: on.includes(m), amount: e?.split?.[m] ?? 0 }])),
  };
  return applySplit(form);
}

/* Keeps the per-member amounts consistent: equal mode recomputes them, unchecked members always get 0. */
export function applySplit(form) {
  const names = Object.keys(form.split).filter((m) => form.split[m].on);
  const equal = form.mode === 'equal' ? splitEqually(parseFloat(form.amount) || 0, names) : null;
  Object.entries(form.split).forEach(([m, s]) => {
    if (!s.on) s.amount = 0;
    else if (equal) s.amount = equal[m] ?? 0;
  });
  return form;
}

/* True when the expense is split equally between the people who take part (as the equal mode would do it). */
export function isEqualSplit(e) {
  const people = Object.keys(e.split || {}).filter((m) => e.split[m] > 0);
  const equal = splitEqually(e.amount, people);
  return people.every((m) => Math.abs(equal[m] - e.split[m]) < 0.011);
}

/* Gift events always use a delivery step; other events default to "nothing to deliver". */
export function onEventChanged(state, form) {
  if (isGift(state, form.event) && form.delivery === 'none') form.delivery = 'todo';
  return form;
}

export const splitTotal = (form) => round(Object.values(form.split)
  .filter((s) => s.on).reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0));

/* People that can be the gift recipient: those of the chosen (or new) event, plus the current value. */
export function recipientOptions(state, form) {
  const people = form.event === NEW_EVENT
    ? parseList(form.newEvent.people)
    : (state.events.find((x) => x.name === form.event)?.recipients ?? []);
  return form.recipient && !people.includes(form.recipient) ? [...people, form.recipient] : people;
}

/* Validates the form and writes the expense (and a new event when needed) into `state`. */
export function submitExpense(state, form) {
  const isNew = form.event === NEW_EVENT;
  const typed = form.newEvent.name.trim();
  if (isNew && !typed) return { error: t('expense.errEvent') };
  const amount = round(parseFloat(form.amount));
  if (!Number.isFinite(amount)) return { error: t('expense.errAmount') };
  const on = Object.keys(form.split).filter((m) => form.split[m].on);
  if (!on.length) return { error: t('expense.errParticipant') };
  const split = Object.fromEntries(Object.entries(form.split)
    .map(([m, s]) => [m, s.on ? round(parseFloat(s.amount) || 0) : 0]));
  const total = round(Object.values(split).reduce((a, b) => a + b, 0));
  if (total !== amount) {
    return { error: t('expense.errSum', { total: fmt(total), amount: fmt(amount) }) };
  }
  const eventName = isNew ? (findEvent(state, typed)?.name ?? typed) : form.event;
  if (isNew) {
    const people = parseList(form.newEvent.people);
    const existing = findEvent(state, eventName);
    if (existing) existing.recipients = [...new Set([...existing.recipients, ...people])];
    else state.events.push({ name: eventName, date: form.newEvent.date, type: 'regular', recipients: people });
  }
  const data = {
    label: form.label.trim(), event: eventName, recipient: form.recipient, paidBy: form.paidBy,
    amount, split, due: form.due, delivery: form.delivery || 'none', date: form.date || '', comment: form.comment.trim(),
  };
  if (!data.label) return { error: t('expense.errLabel') };
  const target = form.id && state.expenses.find((x) => x.id === form.id);
  if (target) { Object.assign(target, data); return { id: target.id, event: eventName }; }
  const id = newId();
  state.expenses.push({ id, ...data });
  return { id, event: eventName, added: true };
}

const fmt = (n) => n.toLocaleString(locale(), { style: 'currency', currency: 'EUR' });
