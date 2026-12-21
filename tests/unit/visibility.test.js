import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleTo } from '../../src/core/expenses.js';
import { computeBalances, computeTotals } from '../../src/core/logic.js';
import { giftBoard } from '../../src/core/gifts.js';
import { eventStatus } from '../../src/core/event-status.js';
import { StateRepository } from '../../src/services/repository.js';

const full = () => ({
  members: ['Ana', 'Ben', 'Cyril'],
  memberUsers: { Ana: 'u1', Ben: 'u2' },
  events: [{ name: 'Noel', type: 'gifts', date: '', recipients: ['Ana', 'Ben', 'Cyril'] }],
  expenses: [
    { id: 'dinner', event: 'Noel', label: 'Dinner', amount: 60, paidBy: 'Ben', recipient: '', due: false, split: { Ana: 20, Ben: 20, Cyril: 20 } },
    { id: 'gift-ana', event: 'Noel', label: 'Book', amount: 30, paidBy: 'Ben', recipient: 'Ana', due: false, split: { Ben: 30 } },
    { id: 'gift-ben', event: 'Noel', label: 'Game', amount: 25, paidBy: 'Cyril', recipient: 'Ben', due: true, split: { Cyril: 25 } },
    { id: 'cyril-only', event: 'Noel', label: 'Taxi', amount: 10, paidBy: 'Cyril', recipient: '', due: false, split: { Cyril: 10, Ana: 0 } },
  ],
  settlements: [
    { id: 's1', from: 'Ben', to: 'Ana', amount: 5 },
    { id: 's2', from: 'Cyril', to: 'Ben', amount: 7 },
  ],
});

test('visibleTo: no gift for the recipient, only expenses the member takes part in', () => {
  const ana = visibleTo(full(), 'Ana', 'u1');
  assert.deepEqual(ana.expenses.map((e) => e.id), ['dinner']);
  assert.deepEqual(ana.settlements.map((s) => s.id), ['s1', 's2']);
});

test('visibleTo: a zero share does not count as taking part', () => {
  assert.ok(!visibleTo(full(), 'Ana', 'u1').expenses.some((e) => e.id === 'cyril-only'));
  assert.ok(visibleTo(full(), 'Cyril', 'u3').expenses.some((e) => e.id === 'cyril-only'));
});

test('visibleTo: the recipient never sees the gift, even when they paid for it', () => {
  const s = full();
  s.expenses.push({ id: 'self', event: 'Noel', label: 'Self', amount: 10, paidBy: 'Ana', recipient: 'Ana', due: false, split: { Ana: 10 } });
  assert.ok(!visibleTo(s, 'Ana', 'u1').expenses.some((e) => e.id === 'self'));
});

test('visibleTo: the creator sees their own rows, but never a gift for themselves', () => {
  const s = full();
  s.expenses.push({ id: 'mine', event: 'Noel', label: 'Mine', amount: 4, paidBy: 'Cyril', recipient: '', due: false, split: { Cyril: 4 }, createdBy: 'u9' });
  s.expenses.push({ id: 'mine-gift', event: 'Noel', label: 'Gift', amount: 4, paidBy: 'Cyril', recipient: 'Ben', due: false, split: { Cyril: 4 }, createdBy: 'u2' });
  assert.ok(visibleTo(s, 'Ben', 'u9').expenses.some((e) => e.id === 'mine'));
  assert.ok(!visibleTo(s, 'Ben', 'u1').expenses.some((e) => e.id === 'mine'));
  assert.ok(!visibleTo(s, 'Ben', 'u2').expenses.some((e) => e.id === 'mine-gift'));
});

test('visibleTo: an unlinked user sees no expenses, but every payment', () => {
  const s = visibleTo(full(), '', 'u7');
  assert.deepEqual(s.expenses, []);
  assert.deepEqual(s.settlements.map((x) => x.id), ['s1', 's2']);
});

test('balances are computed from what the member can see only', () => {
  const ana = visibleTo(full(), 'Ana', 'u1');
  assert.deepEqual(computeBalances(ana, { projected: true }), { Ana: -25, Ben: 38, Cyril: -13 });
  assert.deepEqual(computeBalances(full(), { projected: true }), { Ana: -25, Ben: 38, Cyril: -13 });
  assert.equal(computeTotals(ana).total.paid, 60);
});


test('event status only counts visible expenses', () => {
  const s = visibleTo(full(), 'Ana', 'u1');
  const event = s.events[0];
  assert.equal(eventStatus(s, event).unpaid, 0);
});

test('gift board: the signed-in member gets no card', () => {
  const s = visibleTo(full(), 'Ben', 'u2');
  const board = giftBoard(s, 'Noel', 'all', 'Ben');
  assert.deepEqual(board.people.map((p) => p.name), ['Ana', 'Cyril']);
  assert.equal(board.stats.recipients, 2);
  assert.ok(!giftBoard(full(), 'Noel', 'all', 'Ben').people.some((p) => p.name === 'Ben'));
});

test('repository: createdBy is read for the creator rule but never saved in data', async () => {
  const tables = {
    '/members': [{ name: 'Ana', user_id: 'u1' }],
    '/events': [{ id: 'ev1', name: 'Trip', date: '', recipients: [] }],
    '/expenses': [{ id: 'x1', event_id: 'ev1', data: { label: 'Taxi', amount: 10, paidBy: 'Ana', split: { Ana: 10 } }, created_by: 'u1' }],
    '/settlements': [],
  };
  const calls = [];
  const api = { user: { id: 'u1' }, rest: async (path, opts) => { calls.push({ path, opts }); return opts ? null : tables[path.split('?')[0]]; } };
  const repo = new StateRepository(api);
  const state = await repo.load();
  assert.equal(state.expenses[0].createdBy, 'u1');
  state.expenses[0].amount = 12;
  await repo.save(state);
  const patch = calls.at(-1);
  assert.equal(patch.opts.method, 'PATCH');
  assert.equal(patch.path, '/expenses?id=eq.x1');
  assert.ok(!('createdBy' in patch.opts.body.data));
});

test('repository: a new payment between two other members is a plain insert, not an upsert', async () => {
  const api = { user: { id: 'u1' }, rest: async (path, opts) => { calls.push({ path, opts }); return opts ? null : tables[path.split('?')[0]]; } };
  const tables = {
    '/members': [{ name: 'Ana', user_id: 'u1' }, { name: 'Ben', user_id: null }, { name: 'Cy', user_id: null }],
    '/events': [], '/expenses': [], '/settlements': [],
  };
  const calls = [];
  const repo = new StateRepository(api);
  const state = await repo.load();
  state.settlements.push({ id: 's1', from: 'Ben', to: 'Cy', amount: 5, date: '2026-08-11', event: '', note: '' });
  await repo.save(state);
  const post = calls.find((c) => c.path.startsWith('/settlements') && c.opts?.method === 'POST');
  assert.equal(post.path, '/settlements');
  assert.ok(!post.opts.headers.Prefer.includes('merge-duplicates'));
});
