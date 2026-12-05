import { computeBalances } from './logic.js';
import { giftsOf } from './gifts.js';

const EPSILON = 0.01;

/* What still needs doing on an event: gifts to order, unpaid expenses, and whether everything is settled. */
export function eventStatus(state, event) {
  const name = event.name;
  const expenses = state.expenses.filter((e) => e.event === name);
  const payments = (state.settlements || []).filter((s) => s.event === name);
  const giftsToOrder = event.type === 'gifts'
    ? giftsOf(state, name).filter((g) => g.delivery === 'todo' || g.delivery === 'ordered').length
    : 0;
  const unpaid = expenses.filter((e) => e.due).length;
  const balances = computeBalances(state, { event: name });
  const settled = (expenses.length > 0 || payments.length > 0) && unpaid === 0
    && Object.values(balances).every((v) => Math.abs(v) <= EPSILON);
  return { giftsToOrder, unpaid, settled, attention: giftsToOrder > 0 || unpaid > 0 };
}
