import { t } from './i18n.js';
import { newId } from './expenses.js';

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/* Settlement (reimbursement) rules. A settlement is { id, from, to, amount, date, event, note };
   `event` is optional: when set, the payment also counts in that event's balances. Writes into `state` only when valid. */
function clean(state, { from, to, amount, date, event, note }) {
  const value = Math.round(parseFloat(amount) * 100) / 100;
  if (!from || !to) return { error: t('settle.errPeople') };
  if (from === to) return { error: t('settle.errSame') };
  if (!(value > 0)) return { error: t('settle.errAmount') };
  if (!date) return { error: t('settle.errDate') };
  const linked = event && state.events.some((e) => e.name === event) ? event : '';
  return { data: { from, to, amount: value, date, event: linked, note: String(note || '').trim() } };
}

export function addSettlement(state, form) {
  const { error, data } = clean(state, { date: today(), ...form });
  if (error) return { error };
  state.settlements.push({ id: newId(), ...data });
  return {};
}

export function updateSettlement(state, id, form) {
  const target = state.settlements.find((s) => s.id === id);
  if (!target) return addSettlement(state, form);
  const { error, data } = clean(state, form);
  if (error) return { error };
  Object.assign(target, data);
  return {};
}

export function removeSettlement(state, id) {
  state.settlements = state.settlements.filter((s) => s.id !== id);
  return {};
}
