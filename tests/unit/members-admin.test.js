import test from 'node:test';
import assert from 'node:assert/strict';
import { eventUsage, removeItem, saveItem } from '../../src/core/collections.js';
import { StateRepository } from '../../src/services/repository.js';
import { createDataStore } from '../../src/stores/data.js';
import { normalizeState } from '../../src/core/state.js';
import { AdminRepository } from '../../src/services/admin.js';

const state = () => normalizeState({
  members: ['Ana', 'Ben'],
  memberUsers: { Ana: 'u1' },
  events: [{ name: 'Noel', type: 'gifts', recipients: ['Ana', 'Ben'], id: 'ev1' }],
  expenses: [
    { id: 'x1', event: 'Noel', label: 'Dinner', amount: 20, paidBy: 'Ana', recipient: '', split: { Ana: 10, Ben: 10 } },
    { id: 'x2', event: 'Noel', label: 'Gift', amount: 5, paidBy: 'Ben', recipient: 'Ana', split: { Ben: 5 } },
  ],
  settlements: [{ id: 's1', from: 'Ben', to: 'Ana', amount: 5, event: 'Noel' }],
});

test('renaming a member rewrites paidBy, split keys, recipient, event recipients and payments, and queues the server rename', () => {
  const s = state();
  assert.deepEqual(saveItem(s, 'members', 0, { name: 'Anna', userId: 'u1' }), {});
  assert.equal(s.expenses[0].paidBy, 'Anna');
  assert.deepEqual(s.expenses[0].split, { Ben: 10, Anna: 10 });
  assert.equal(s.expenses[1].recipient, 'Anna');
  assert.deepEqual(s.events[0].recipients, ['Anna', 'Ben']);
  assert.equal(s.settlements[0].to, 'Anna');
  assert.deepEqual(s.renames, [{ from: 'Ana', to: 'Anna' }]);
  assert.deepEqual(s.memberUsers, { Anna: 'u1' });
});

test('a member only referenced by a gift recipient is in use', () => {
  const s = state();
  s.expenses = [{ id: 'g', event: 'Noel', paidBy: 'Ben', recipient: 'Ana', split: { Ben: 5 } }];
  s.settlements = [];
  assert.match(removeItem(s, 'members', 0).error, /Ana/);
});

test('removing a member / event uses the server counts, which include rows the user cannot see', () => {
  const s = state();
  s.expenses = []; // what row security shows to this user
  s.settlements = [];
  const counts = { members: [{ name: 'Ana', expenses: 2, settlements: 1 }, { name: 'Ben', expenses: 0, settlements: 0 }], events: [{ name: 'Noel', expenses: 3, gifts: 2, settlements: 1 }] };
  assert.deepEqual(removeItem(s, 'members', 1, counts), {});
  assert.match(removeItem(s, 'members', 0, counts).error, /3 item/);
  assert.deepEqual(eventUsage(s, 0, counts), { expenses: 3, payments: 1, gifts: 2 });
  assert.deepEqual(eventUsage(s, 0), { expenses: 0, payments: 0, gifts: 0 });
});

function fakeClient(log, { base } = {}) {
  return {
    user: { id: 'u1' },
    rest: async (path, options = {}) => {
      log.push({ path, method: options.method || 'GET', body: options.body });
      if (path.startsWith('/members')) return base.members;
      if (path.startsWith('/events')) return base.events;
      if (path.startsWith('/expenses')) return base.expenses;
      if (path.startsWith('/settlements')) return base.settlements;
      return null;
    },
  };
}

test('saving a renamed member calls rename_member once, then sends nothing else for the rewritten rows', async () => {
  const log = [];
  const base = {
    members: [{ name: 'Ana', user_id: 'u1' }, { name: 'Ben', user_id: null }],
    events: [{ id: 'ev1', name: 'Noel', date: '', type: 'gifts', recipients: ['Ana', 'Ben'] }],
    expenses: [{ id: 'x1', event_id: 'ev1', created_by: 'u1', data: { label: 'Dinner', amount: 20, paidBy: 'Ana', recipient: '', split: { Ana: 10, Ben: 10 } } }],
    settlements: [{ id: 's1', data: { from: 'Ben', to: 'Ana', amount: 5, event: 'Noel' } }],
  };
  const repo = new StateRepository(fakeClient(log, { base }));
  const s = await repo.load();
  log.length = 0;
  assert.deepEqual(saveItem(s, 'members', 0, { name: 'Anna', userId: 'u1' }), {});
  await repo.save(s);
  assert.deepEqual(log.map((c) => [c.method, c.path]), [['POST', '/rpc/rename_member']]);
  assert.deepEqual(log[0].body, { old_name: 'Ana', new_name: 'Anna' });
  assert.deepEqual(s.renames, []);
  // a second save has nothing left to send
  log.length = 0;
  await repo.save(s);
  assert.deepEqual(log, []);
});

test('usageCounts returns null when the server refuses (not an administrator)', async () => {
  const repo = new StateRepository({ rest: async () => { throw new Error('forbidden'); } });
  assert.equal(await repo.usageCounts(), null);
});

test('data store: a failed load or save reports the error to the session check', async () => {
  const seen = [];
  const repo = { load: async () => { throw new Error('JWT expired'); }, users: async () => [], save: async () => { throw new Error('nope'); } };
  const store = createDataStore(repo);
  store.onRequestError = (e) => seen.push(e.message);
  await store.load();
  await store.commit(() => ({}));
  assert.deepEqual(seen, ['JWT expired', 'nope']);
  assert.equal(store.loaded, false);
});

test('partial view: always for non-administrators; for administrators only when some expenses are hidden', () => {
  const store = createDataStore({});
  store.state = state();
  const events = [{ name: 'Noel', expenseCount: 2 }];
  assert.equal(store.partial(false, events), true);
  assert.equal(store.partial(true, events), false);
  assert.equal(store.partial(true, [{ name: 'Noel', expenseCount: 3 }]), true);
  assert.equal(store.partial(true, [{ name: 'Noel', expenseCount: 3 }], 'Other'), false);
});

test('admin overview takes the expense counts from usage_counts (hidden rows included), falling back to the visible ones', async () => {
  const rest = (usage) => async (path) => {
    if (path.startsWith('/profiles')) return [];
    if (path.startsWith('/events')) return [{ id: 'ev1', name: 'Noel' }];
    if (path.startsWith('/event_access')) return [];
    if (path === '/rpc/usage_counts') { if (!usage) throw new Error('missing'); return usage; }
    if (path.startsWith('/expenses')) return [{ id: 'x', event_id: 'ev1' }];
    return null;
  };
  const full = await new AdminRepository({ rest: rest({ events: [{ id: 'ev1', expenses: 4 }], members: [] }) }).overview();
  assert.equal(full.events[0].expenseCount, 4);
  const fallback = await new AdminRepository({ rest: rest(null) }).overview();
  assert.equal(fallback.events[0].expenseCount, 1);
});
