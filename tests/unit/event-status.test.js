import test from 'node:test';
import assert from 'node:assert/strict';
import { eventStatus } from '../../src/core/event-status.js';
import { tabsForType } from '../../src/core/event-tabs.js';
import en from '../../src/i18n/en.js';
import fr from '../../src/i18n/fr.js';
import de from '../../src/i18n/de.js';

const base = (over = {}) => ({ members: ['a', 'b'], events: [], expenses: [], settlements: [], memberUsers: {}, ...over });
const exp = (o) => ({ amount: 10, paidBy: 'a', due: false, split: { a: 5, b: 5 }, event: 'E', delivery: 'none', ...o });

test('gifts to order counts todo and ordered gifts of gift events only', () => {
  const state = base({ expenses: [exp({ recipient: 'b', delivery: 'todo' }), exp({ recipient: 'b', delivery: 'ordered' }), exp({ recipient: 'b', delivery: 'received' })] });
  assert.equal(eventStatus(state, { name: 'E', type: 'gifts' }).giftsToOrder, 2);
  assert.equal(eventStatus(state, { name: 'E', type: 'regular' }).giftsToOrder, 0);
  assert.equal(eventStatus(state, { name: 'E', type: 'gifts' }).attention, true);
});

test('unpaid counts due expenses and blocks settled', () => {
  const state = base({ expenses: [exp({ due: true })] });
  const s = eventStatus(state, { name: 'E', type: 'regular' });
  assert.equal(s.unpaid, 1);
  assert.equal(s.settled, false);
  assert.equal(s.attention, true);
});

test('settled needs activity and balanced members', () => {
  const ev = { name: 'E', type: 'regular' };
  assert.equal(eventStatus(base(), ev).settled, false);
  assert.equal(eventStatus(base({ expenses: [exp()] }), ev).settled, false);
  const paid = base({ expenses: [exp()], settlements: [{ from: 'b', to: 'a', amount: 5, event: 'E' }] });
  const s = eventStatus(paid, ev);
  assert.equal(s.settled, true);
  assert.equal(s.attention, false);
  const even = base({ expenses: [exp({ split: { a: 10 } })] });
  assert.equal(eventStatus(even, ev).settled, true);
});

test('tabsForType', () => {
  assert.deepEqual(tabsForType('regular'), ['expenses', 'balances', 'payments']);
  assert.deepEqual(tabsForType('gifts'), ['gifts', 'expenses', 'balances', 'payments']);
  assert.deepEqual(tabsForType('anniversary'), ['anniversary', 'expenses', 'balances', 'payments']);
});

test('translations have the same keys', () => {
  const keys = Object.keys(en).sort();
  assert.deepEqual(Object.keys(fr).sort(), keys);
  assert.deepEqual(Object.keys(de).sort(), keys);
});
