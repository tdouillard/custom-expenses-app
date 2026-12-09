import { normalizeState } from '../core/state.js';
import { newId, visibleTo } from '../core/expenses.js';
import { renameMemberInState } from '../core/collections.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = (list) => new Map(list.map((x) => [x.id, x]));

/* Loads what the signed-in user may see (RLS filters events and expenses) and saves only what changed. */
export class StateRepository {
  constructor(client) {
    this.client = client;
    this.base = null;
  }

  async load() {
    const [members, events, expenses, settlements] = await Promise.all([
      this.client.rest('/members?select=name,user_id&order=created_at,name'),
      this.client.rest('/events?select=*&order=created_at,name'),
      this.client.rest('/expenses?select=id,event_id,data,created_by&order=updated_at,id'),
      this.client.rest('/settlements?select=id,data&order=created_at,id'),
    ]);
    const names = new Map(events.map((e) => [e.id, e.name]));
    const userId = this.client.user?.id || '';
    const memberUsers = Object.fromEntries(members.filter((m) => m.user_id).map((m) => [m.name, m.user_id]));
    const me = Object.keys(memberUsers).find((name) => memberUsers[name] === userId) || '';
    const state = visibleTo(normalizeState({
      members: members.map((m) => m.name),
      memberUsers,
      events,
      expenses: expenses.filter((x) => names.has(x.event_id)).map((x) => ({ ...x.data, id: x.id, event: names.get(x.event_id), createdBy: x.created_by })),
      settlements: settlements.map((x) => ({ ...x.data, id: x.id })),
    }), me, userId);
    this.base = clone(state);
    return state;
  }


  /* Users a member can be linked to: names for everyone, emails only for administrators (see user_directory in schema.sql). */
  users() {
    return this.client.rest('/rpc/user_directory', { method: 'POST', body: {} });
  }

  /* True counts of what each event and member holds, hidden rows included (administrators only; null for anyone else or on
     failure, the caller then falls back to what the user sees). Shape: { events: [{ id, name, expenses, gifts, settlements }],
     members: [{ name, expenses, settlements }] }. */
  async usageCounts() {
    try {
      return await this.client.rest('/rpc/usage_counts', { method: 'POST', body: {} });
    } catch {
      return null;
    }
  }

  /* A member rename is done by the server, which also rewrites the rows this user cannot see (rename_member, administrators
     only). `base` then follows it, so the diff below only sends what really changed. */
  async #applyRenames(state, base) {
    for (const { from, to } of state.renames || []) {
      await this.client.rest('/rpc/rename_member', { method: 'POST', body: { old_name: from, new_name: to } });
      const i = base.members.indexOf(from);
      if (i >= 0) base.members[i] = to;
      if (base.memberUsers?.[from]) { base.memberUsers[to] = base.memberUsers[from]; delete base.memberUsers[from]; }
      renameMemberInState(base, from, to);
    }
    state.renames = [];
  }

  /* Assigns missing ids in place, then diffs `state` against the last loaded/saved copy. */
  async save(state) {
    state.events.forEach((e) => { e.id ||= newId(); });
    state.settlements.forEach((s) => { s.id ||= newId(); });
    const base = this.base || normalizeState();
    await this.#applyRenames(state, base);
    const rows = this.#rows(state);
    const old = this.#rows(base);
    const upserts = (key) => rows[key].filter((r) => !same(r, old[key].find((o) => o.id === r.id)));
    const removed = (key, id = 'id') => old[key].filter((o) => !rows[key].some((r) => r[id] === o[id]));

    const post = (table, list, conflict) => list.length && this.client.rest(`/${table}?on_conflict=${conflict}`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: list,
    });
    const del = (table, column, values) => values.length && this.client.rest(
      `/${table}?${column}=in.(${values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',')})`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
    );

    await post('members', rows.members.filter((m) => !same(m, old.members.find((o) => o.name === m.name))), 'name');
    await post('events', upserts('events'), 'id');
    await this.#write('expenses', upserts('expenses'), old.expenses);
    await this.#write('settlements', upserts('settlements'), old.settlements);
    await del('settlements', 'id', removed('settlements').map((x) => x.id));
    await del('expenses', 'id', removed('expenses').map((x) => x.id));
    await del('events', 'id', removed('events').map((x) => x.id));
    await del('members', 'name', removed('members', 'name').map((x) => x.name));
    this.base = clone(state);
  }

  /* Rows that row security may hide from their author (a payment between two other members, a gift for oneself) cannot go
     through an upsert: ON CONFLICT DO UPDATE also checks the new row against the select policy. New rows are therefore
     plain inserts and known rows plain updates. */
  async #write(table, list, previous) {
    const known = new Set(previous.map((o) => o.id));
    const added = list.filter((r) => !known.has(r.id));
    if (added.length) {
      await this.client.rest(`/${table}`, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: added });
    }
    for (const { id, ...changes } of list.filter((r) => known.has(r.id))) {
      await this.client.rest(`/${table}?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: changes,
      });
    }
  }

  #rows(state) {
    const ids = new Map(state.events.map((e) => [e.name, e.id]));
    return {
      members: state.members.map((name) => ({ name, user_id: state.memberUsers?.[name] || null })),
      events: state.events.map((e) => ({ id: e.id, name: e.name, date: e.date || '', type: e.type || 'regular', recipients: e.recipients || [] })),
      expenses: state.expenses.filter((x) => ids.has(x.event)).map(({ id, event, createdBy, ...data }) => ({ id, event_id: ids.get(event), data })),
      settlements: state.settlements.map(({ id, ...data }) => ({ id, data })),
    };
  }
}
