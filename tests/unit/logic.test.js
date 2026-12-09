import test from 'node:test';
import assert from 'node:assert/strict';
import { splitEqually, computeBalances, suggestTransfers } from '../../src/core/logic.js';
import { eur, norm, parseList, balanceLabel, signClass } from '../../src/core/format.js';
import { t } from '../../src/core/i18n.js';
import { emptyState, normalizeState, byEventDate } from '../../src/core/state.js';
import { parseCsv, parseAmount } from '../../src/core/csv.js';
import { buildShareMessage } from '../../src/core/share.js';
import { rowStatus, filterExpenses, sumAmounts, deliveryFromOrder } from '../../src/core/expenses.js';
import { giftBoard, advanceDelivery, markPaid } from '../../src/core/gifts.js';
import { saveItem } from '../../src/core/collections.js';
import { addSettlement, updateSettlement, removeSettlement } from '../../src/core/settlements.js';
import { paidAndShare } from '../../src/core/logic.js';
import { formFromExpense, submitExpense, isEqualSplit } from '../../src/core/expense-form.js';
import { linkMember } from '../../src/core/collections.js';

test('splitEqually distributes cents', () => {
  assert.deepEqual(splitEqually(100, ['a', 'b', 'c']), { a: 33.34, b: 33.33, c: 33.33 });
});

test('balances ignore due expenses unless projected', () => {
  const state = {
    members: ['a', 'b'],
    expenses: [
      { amount: 100, paidBy: 'a', due: false, split: { a: 50, b: 50 } },
      { amount: 40, paidBy: 'b', due: true, split: { a: 20, b: 20 } },
    ],
    settlements: [],
  };
  assert.deepEqual(computeBalances(state), { a: 50, b: -50 });
  assert.deepEqual(computeBalances(state, { projected: true }), { a: 30, b: -30 });
});

test('settlements and transfers', () => {
  const state = {
    members: ['a', 'b', 'c'],
    expenses: [{ amount: 90, paidBy: 'a', due: false, split: { a: 30, b: 30, c: 30 } }],
    settlements: [{ from: 'b', to: 'a', amount: 30 }],
  };
  const bal = computeBalances(state);
  assert.deepEqual(bal, { a: 30, b: 0, c: -30 });
  assert.deepEqual(suggestTransfers(bal), [{ from: 'c', to: 'a', amount: 30 }]);
});

test('format helpers', () => {
  assert.equal(norm('  Évènement '), 'evenement');
  assert.deepEqual(parseList('a, b,,a'), ['a', 'b']);
  assert.equal(t(balanceLabel(0)), 'settled up');
  assert.equal(signClass(-1), 'neg');
  assert.match(eur(12.5), /12\.50/);
});

test('state normalisation', () => {
  assert.deepEqual(emptyState(), { members: [], events: [], expenses: [], settlements: [], memberUsers: {} });
  const s = normalizeState(null);
  assert.deepEqual(s.members, []);
  assert.ok(byEventDate({ date: '2024-01-01' }, { date: '2024-02-01' }) < 0);
});

test('csv parsing', () => {
  assert.deepEqual(parseCsv('a;b\n"c;d";e').slice(0, 2).map((r) => r.length), [2, 2]);
  assert.equal(parseAmount('12,50'), 12.5);
});

test('expense helpers', () => {
  const list = [{ amount: 10.1 }, { amount: 20.2 }];
  assert.equal(sumAmounts(list), 30.3);
  assert.equal(deliveryFromOrder({ order: 'waiting' }), 'ordered');
  assert.equal(deliveryFromOrder({ order: 'sent' }), 'received');
  assert.equal(deliveryFromOrder({ order: 'na', recipient: 'Rita' }), 'none');
  assert.equal(deliveryFromOrder({ order: 'na', recipient: 'Rita' }, true), 'todo');
  assert.equal(deliveryFromOrder({ order: 'na' }, true), 'none');
  const state = { members: ['a'], events: [], settlements: [], expenses: [
    { id: 1, event: 'X', paidBy: 'a', amount: 1, due: false, split: { a: 1 } },
    { id: 2, event: 'Y', paidBy: 'a', amount: 2, due: false, split: { a: 2 } },
  ] };
  assert.equal(filterExpenses(state, { event: 'X' }).length, 1);
  assert.equal(filterExpenses(state, {}).length, 2);
});

test('linkMember renames the member to the user and keeps its expenses', () => {
  const s = { members: ['Bob', 'Al'], events: [], settlements: [], memberUsers: {}, expenses: [{ paidBy: 'Bob', split: { Bob: 5, Al: 5 } }] };
  assert.deepEqual(linkMember(s, 'u1', 'Bob', 'Robert'), {});
  assert.deepEqual(s.members, ['Robert', 'Al']);
  assert.deepEqual(s.memberUsers, { Robert: 'u1' });
  assert.equal(s.expenses[0].paidBy, 'Robert');
  assert.deepEqual(linkMember(s, 'u1', 'Al'), {});
  assert.deepEqual(s.memberUsers, { Al: 'u1' });
  assert.deepEqual(linkMember(s, 'u2', 'Al'), {});
  assert.deepEqual(s.memberUsers, { Al: 'u2' });
});

test('filterExpenses sorts by any column, defaulting to event date', () => {
  const s = {
    members: [], settlements: [], memberUsers: {},
    events: [{ name: 'B', date: '2024-01-01', recipients: [] }, { name: 'A', date: '2024-06-01', recipients: [] }],
    expenses: [
      { id: '1', event: 'A', label: 'zeta', amount: 5, paidBy: 'x' },
      { id: '2', event: 'B', label: 'alpha', amount: 50, paidBy: '' },
      { id: '3', event: 'A', label: '', amount: 20, paidBy: 'a' },
    ],
  };
  const ids = (sort) => filterExpenses(s, {}, sort).map((e) => e.id).join('');
  assert.equal(ids(null), '213');
  assert.equal(ids({ key: 'event', dir: 'desc' }), '132');
  assert.equal(ids({ key: 'amount', dir: 'desc' }), '231');
  assert.equal(ids({ key: 'label', dir: 'asc' }), '213');
  assert.equal(ids({ key: 'paidBy', dir: 'asc' }), '312');
});

test('event filter accepts several events', () => {
  const s = { members: [], settlements: [], memberUsers: {}, events: [{ name: 'A', date: '', recipients: [] }, { name: 'B', date: '', recipients: [] }, { name: 'C', date: '', recipients: [] }],
    expenses: [{ id: '1', event: 'A', amount: 1 }, { id: '2', event: 'B', amount: 1 }, { id: '3', event: 'C', amount: 1 }] };
  assert.equal(filterExpenses(s, { event: ['A', 'C'] }).map((e) => e.id).join(''), '13');
  assert.equal(filterExpenses(s, { event: [] }).length, 3);
});

test('rowStatus: orange when delivery pending, else red when unpaid, else green', () => {
  assert.equal(rowStatus({ due: true, delivery: 'ordered' }), 'row-warn');
  assert.equal(rowStatus({ due: false, delivery: 'todo' }), 'row-warn');
  assert.equal(rowStatus({ due: true, delivery: 'none' }), 'row-due');
  assert.equal(rowStatus({ due: false, delivery: 'received' }), 'row-paid');
  assert.equal(rowStatus({ due: false, delivery: 'none' }), 'row-paid');
});

test('buildShareMessage condenses the dashboard without members/events lists', () => {
  const s = { members: ['Alice', 'Bob'], memberUsers: {}, settlements: [{ from: 'Bob', to: 'Alice', amount: 10, date: '' }],
    events: [{ name: 'Trip', date: '2024-05-01', recipients: [] }],
    expenses: [{ id: '1', event: 'Trip', label: 'Hotel', amount: 100, paidBy: 'Alice', recipient: 'Mamie', due: false, delivery: 'received', split: { Alice: 50, Bob: 50 } }] };
  const m = buildShareMessage(s);
  assert.match(m, /Balances/);
  assert.match(m, /Bob → Alice/);
  assert.match(m, /Trip.*€100\.00/);
  assert.match(m, /🟢 Hotel — €100\.00 \(Alice €50\.00 · Bob €50\.00\) — paid by Alice, for Mamie/);
  assert.doesNotMatch(m, /[\u202f\u00a0]/);
});

test('buildShareMessage can be scoped to one event', () => {
  const exp = (event, label) => ({ id: label, event, label, amount: 100, paidBy: 'Alice', due: false, delivery: 'received', split: { Alice: 50, Bob: 50 } });
  const s = { members: ['Alice', 'Bob'], memberUsers: {}, settlements: [], events: [], expenses: [exp('Trip', 'Hotel'), exp('Party', 'Cake')] };
  const m = buildShareMessage(s, 'Trip');
  assert.match(m, /^💸 Trip/);
  assert.match(m, /Hotel/);
  assert.doesNotMatch(m, /Cake/);
});

test('balances can be limited to one event; payments count there only when linked to it', () => {
  const state = {
    members: ['a', 'b'],
    expenses: [
      { event: 'X', amount: 100, paidBy: 'a', due: false, split: { a: 50, b: 50 } },
      { event: 'Y', amount: 40, paidBy: 'b', due: false, split: { a: 20, b: 20 } },
    ],
    settlements: [{ from: 'b', to: 'a', amount: 30, event: 'X' }, { from: 'a', to: 'b', amount: 5, event: '' }],
  };
  assert.deepEqual(computeBalances(state, { event: 'X' }), { a: 20, b: -20 });
  assert.deepEqual(computeBalances(state, { event: 'Y' }), { a: -20, b: 20 });
  assert.deepEqual(computeBalances(state), { a: 5, b: -5 });
  assert.deepEqual(paidAndShare(state, { event: 'X' }), { paid: { a: 100, b: 0 }, share: { a: 50, b: 50 } });
});

test('state normalisation migrates order status to delivery steps and fills new fields', () => {
  const s = normalizeState({
    members: ['a'],
    events: [{ name: 'Noel', date: '', recipients: ['Rita'], type: 'gifts' }, { name: 'Trip', date: '', recipients: [] }, { name: 'Wedding', date: '2026-06-10', recipients: [], type: 'anniversary' }],
    expenses: [
      { id: '1', event: 'Noel', recipient: 'Rita', order: 'na', amount: 1, paidBy: 'a', split: { a: 1 } },
      { id: '2', event: 'Trip', recipient: '', order: 'waiting', amount: 1, paidBy: 'a', split: { a: 1 } },
      { id: '3', event: 'Trip', recipient: '', order: 'na', amount: 1, paidBy: 'a', split: { a: 1 } },
    ],
    settlements: [{ id: 's', from: 'a', to: 'b', amount: 1, date: '2024-01-01' }],
  });
  assert.deepEqual(s.events.map((e) => e.type), ['gifts', 'regular', 'anniversary']);
  assert.deepEqual(s.expenses.map((e) => e.delivery), ['todo', 'ordered', 'none']);
  assert.ok(s.expenses.every((e) => !('order' in e) && e.date === ''));
  assert.deepEqual(s.settlements[0], { id: 's', from: 'a', to: 'b', amount: 1, date: '2024-01-01', event: '', note: '' });
});

test('event collections preserve anniversary type', () => {
  const s = { members: [], memberUsers: {}, events: [], expenses: [], settlements: [] };
  assert.deepEqual(saveItem(s, 'events', -1, { name: 'Silver wedding', date: '2026-06-10', type: 'anniversary', recipients: [] }), {});
  assert.equal(s.events[0].type, 'anniversary');
  assert.equal(s.events[0].date, '2026-06-10');
});

test('settlements: date, optional event and note; edit and delete by id', () => {
  const s = { members: ['a', 'b'], events: [{ name: 'X' }], expenses: [], settlements: [] };
  assert.ok(addSettlement(s, { from: 'a', to: 'a', amount: 5 }).error);
  assert.ok(addSettlement(s, { from: 'a', to: 'b', amount: 5, date: '' }).error);
  assert.deepEqual(addSettlement(s, { from: 'a', to: 'b', amount: '12.5', date: '2024-05-01', event: 'X', note: ' cash ' }), {});
  const [p] = s.settlements;
  assert.deepEqual({ ...p, id: undefined }, { id: undefined, from: 'a', to: 'b', amount: 12.5, date: '2024-05-01', event: 'X', note: 'cash' });
  assert.deepEqual(updateSettlement(s, p.id, { ...p, amount: 20, event: 'Unknown' }), {});
  assert.equal(s.settlements[0].amount, 20);
  assert.equal(s.settlements[0].event, '');
  removeSettlement(s, p.id);
  assert.equal(s.settlements.length, 0);
});

test('gift board: recipients, filters, summary and quick actions', () => {
  const s = {
    members: ['a', 'b'],
    events: [{ name: 'Noel', type: 'gifts', recipients: ['Rita', 'Parents'] }],
    settlements: [],
    expenses: [
      { id: '1', event: 'Noel', recipient: 'Rita', amount: 30, paidBy: 'a', due: false, delivery: 'received', split: { a: 15, b: 15 } },
      { id: '2', event: 'Noel', recipient: 'Rita', amount: 20, paidBy: 'b', due: true, delivery: 'todo', split: { a: 10, b: 10 } },
      { id: '3', event: 'Noel', recipient: 'Loic', amount: 10, paidBy: 'b', due: false, delivery: 'given', split: { a: 5, b: 5 } },
      { id: '4', event: 'Noel', recipient: '', amount: 5, paidBy: 'a', due: false, delivery: 'none', split: { a: 5 } },
    ],
  };
  const all = giftBoard(s, 'Noel');
  assert.deepEqual(all.people.map((p) => [p.name, p.status]), [['Rita', 'pending'], ['Parents', 'none'], ['Loic', 'done']]);
  assert.equal(all.people[2].listed, false);
  assert.deepEqual(all.stats, { recipients: 2, covered: 1, uncovered: 1, gifts: 3, budget: 60, paid: 40, unpaid: 20, unpaidCount: 1, delivered: 2, undelivered: 1, toOrder: 1, toOrderAmount: 20, toOrderBy: [{ name: 'b', amount: 20, count: 1 }] });
  assert.equal(all.unassigned.length, 0);
  assert.deepEqual(giftBoard(s, 'Noel', 'unpaid').people.map((p) => p.name), ['Rita']);
  assert.deepEqual(giftBoard(s, 'Noel', 'undelivered').people[0].gifts.map((g) => g.id), ['2']);
  advanceDelivery(s, '2');
  assert.equal(s.expenses[1].delivery, 'ordered');
  markPaid(s, '2');
  assert.equal(s.expenses[1].due, false);
});

test('gift board: to-order filter keeps uncovered recipients and drops ordered ones', () => {
  const s = {
    members: ['a', 'b'],
    events: [{ name: 'Noel', type: 'gifts', recipients: ['Rita', 'Parents', 'Loic', 'a'] }],
    settlements: [],
    expenses: [
      { id: '1', event: 'Noel', recipient: 'Rita', amount: 30, paidBy: 'a', due: false, delivery: 'received', split: { a: 15, b: 15 } },
      { id: '2', event: 'Noel', recipient: 'Rita', amount: 20, paidBy: 'b', due: true, delivery: 'todo', split: { a: 10, b: 10 } },
      { id: '5', event: 'Noel', recipient: 'a', amount: 15, paidBy: 'b', due: false, delivery: 'todo', split: { b: 15 } },
      { id: '6', event: 'Noel', recipient: '', amount: 7.5, paidBy: 'a', due: false, delivery: 'todo', split: { a: 7.5 } },
      { id: '7', event: 'Noel', recipient: 'Loic', amount: 10, paidBy: 'b', due: false, delivery: 'ordered', split: { a: 5, b: 5 } },
    ],
  };
  const board = giftBoard(s, 'Noel', 'todo', 'a');
  assert.deepEqual(board.people.map((p) => p.name), ['Rita', 'Parents']);
  assert.deepEqual(board.people[0].gifts.map((g) => g.id), ['2']);
  assert.equal(board.people[0].toOrder, 1);
  assert.equal(board.people[1].count, 0);
  assert.deepEqual(board.unassigned.map((g) => g.id), ['6']);
  assert.equal(board.people.some((p) => p.name === 'a'), false);
  assert.equal(board.stats.toOrder, 3);
  assert.equal(board.stats.toOrderAmount, 42.5);
  assert.equal(board.stats.uncovered, 1);
  assert.equal(board.stats.recipients, 3);
  assert.equal(board.stats.covered, 2);
  // toOrderBy: one entry per buyer among the same todo gifts; 'me' (a) is not excluded, as with toOrder
  assert.deepEqual(board.stats.toOrderBy, [{ name: 'b', amount: 35, count: 2 }, { name: 'a', amount: 7.5, count: 1 }]);
  // gifts with no buyer are grouped under '' and sorted last, even when their amount is larger
  const buyerless = { ...s, expenses: [...s.expenses, { id: '8', event: 'Noel', recipient: 'Rita', amount: 10, paidBy: '', due: false, delivery: 'todo', split: {} }] };
  assert.deepEqual(giftBoard(buyerless, 'Noel', 'todo', 'a').stats.toOrderBy, [{ name: 'b', amount: 35, count: 2 }, { name: 'a', amount: 7.5, count: 1 }, { name: '', amount: 10, count: 1 }]);
  // payers come from the todo gifts whatever the active filter is
  assert.equal(giftBoard(s, 'Noel', 'all', 'a').stats.toOrderBy.find((p) => p.name === 'b').count, 2);
});

test('expense form: date, delivery default for gift events, equal split detection', () => {
  const s = { members: ['a', 'b'], memberUsers: {}, settlements: [], expenses: [],
    events: [{ name: 'Noel', date: '', type: 'gifts', recipients: ['Rita'] }, { name: 'Trip', date: '', type: 'regular', recipients: [] }] };
  const f = formFromExpense(s, null, { event: 'Noel', recipient: 'Rita', paidBy: 'b' });
  assert.equal(f.delivery, 'todo');
  assert.equal(f.recipient, 'Rita');
  assert.equal(f.paidBy, 'b');
  assert.match(f.date, /^\d{4}-\d{2}-\d{2}$/);
  Object.assign(f, { label: 'Book', amount: '20' });
  f.split.a.amount = 10; f.split.b.amount = 10;
  const r = submitExpense(s, f);
  assert.equal(r.added, true);
  assert.equal(s.expenses[0].delivery, 'todo');
  assert.ok(isEqualSplit(s.expenses[0]));
  assert.equal(formFromExpense(s, null, { event: 'Trip' }).delivery, 'none');
  assert.ok(submitExpense(s, { ...formFromExpense(s), label: ' ', amount: '5' }).error);
});
