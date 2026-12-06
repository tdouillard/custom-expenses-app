import { t } from './i18n.js';
import { norm } from './format.js';

/* Generic add / rename / delete of the collections shown in the manage dialog (members, events).
   Each handler describes how a collection is stored and which expense fields reference it. */
const links = (s) => (s.memberUsers ||= {});

/* Member renames waiting to be saved: the repository sends each one to the server (rename_member), which also rewrites
   the rows this user cannot see. The client-side rewrite below keeps the visible copy in step. */
const pendingRenames = (s) => (s.renames ||= []);

/* Gives the references to `old` (expenses: paidBy, split, recipient; event recipients; payments: from, to) to `name`. */
export function renameMemberInState(s, old, name) {
  s.expenses.forEach((e) => {
    if (e.paidBy === old) e.paidBy = name;
    if (e.recipient === old) e.recipient = name;
    if (e.split && old in e.split) { e.split[name] = e.split[old]; delete e.split[old]; }
  });
  s.events.forEach((ev) => { ev.recipients = (ev.recipients || []).map((r) => (r === old ? name : r)); });
  s.settlements.forEach((x) => {
    if (x.from === old) x.from = name;
    if (x.to === old) x.to = name;
  });
}

/* The server's true usage counts (hidden rows included, administrators only) for one member / event, or null. */
const countOf = (counts, kind, name) => counts?.[kind]?.find((c) => c.name === name) || null;

const HANDLERS = {
  members: {
    items: (s) => s.members.map((name) => ({ name, userId: links(s)[name] || '' })),
    blank: () => ({ name: '', userId: '' }),
    nameAt: (s, i) => s.members[i],
    names: (s) => s.members,
    usage: (s, name, counts = null) => {
      const c = countOf(counts, 'members', name);
      if (c) return c.expenses + c.settlements;
      return s.expenses.filter((e) => e.paidBy === name || e.recipient === name || (e.split?.[name] || 0) > 0).length
        + s.settlements.filter((x) => x.from === name || x.to === name).length;
    },
    insert: (s, d) => {
      s.members.push(d.name);
      if (d.userId) links(s)[d.name] = d.userId;
    },
    update(s, i, d) {
      const old = s.members[i];
      s.members[i] = d.name;
      delete links(s)[old];
      if (d.userId) links(s)[d.name] = d.userId;
      if (old === d.name) return;
      pendingRenames(s).push({ from: old, to: d.name });
      renameMemberInState(s, old, d.name);
    },
    remove: (s, i) => { delete links(s)[s.members[i]]; s.members.splice(i, 1); },
  },
  events: {
    items: (s) => s.events.map((e) => ({ ...e, recipients: [...e.recipients] })),
    blank: () => ({ name: '', date: '', type: 'regular', recipients: [] }),
    nameAt: (s, i) => s.events[i].name,
    names: (s) => s.events.map((e) => e.name),
    usage: (s, name, counts = null) => {
      const c = countOf(counts, 'events', name);
      if (c) return c.expenses + c.settlements;
      return s.expenses.filter((e) => e.event === name).length + s.settlements.filter((x) => x.event === name).length;
    },
    insert: (s, d) => { s.events.push({ name: d.name, date: d.date || '', type: ['gifts', 'anniversary'].includes(d.type) ? d.type : 'regular', recipients: [...d.recipients] }); },
    update(s, i, d) {
      const ev = s.events[i];
      const old = ev.name;
      Object.assign(ev, { name: d.name, date: d.date || '', type: ['gifts', 'anniversary'].includes(d.type) ? d.type : 'regular', recipients: [...d.recipients] });
      s.expenses.forEach((e) => {
        if (e.event === old) e.event = d.name;
        if (e.event === d.name && e.recipient && !ev.recipients.includes(e.recipient)) e.recipient = '';
      });
      s.settlements.forEach((x) => { if (x.event === old) x.event = d.name; });
    },
    remove: (s, i) => { s.events.splice(i, 1); },
  },
};

const LABELS = { members: 'collections.nameTakenMember', events: 'collections.nameTakenEvent' };

export const itemsOf = (state, kind) => HANDLERS[kind].items(state);

/* Items with their position in the state, optionally sorted by a field (empty values last). */
export function listItems(state, kind, sortBy = null) {
  const rows = itemsOf(state, kind).map((item, index) => ({ item, index }));
  if (!sortBy) return rows;
  return rows.sort((a, b) => (a.item[sortBy] || '\uffff').localeCompare(b.item[sortBy] || '\uffff'));
}
export const blankItem = (kind) => HANDLERS[kind].blank();

function validate(state, kind, index, draft) {
  const h = HANDLERS[kind];
  const name = String(draft.name ?? '').trim();
  if (!name) return t('common.enterName');
  const clash = h.names(state).some((n, i) => i !== index && norm(n) === norm(name));
  if (clash) return t(LABELS[kind]);
  if (kind === 'members' && draft.userId && state.members.some((n, i) => i !== index && links(state)[n] === draft.userId)) {
    return t('collections.userLinked');
  }
  return '';
}

/* Makes `memberName` stand for the user (renamed to `newName` when given); `memberName` empty just unlinks the user. */
export function linkMember(state, userId, memberName, newName = '') {
  Object.keys(links(state)).forEach((n) => { if (links(state)[n] === userId) delete links(state)[n]; });
  if (!memberName) return {};
  const index = state.members.indexOf(memberName);
  if (index < 0) return { error: t('collections.memberNotFound', { name: memberName }) };
  return saveItem(state, 'members', index, { name: newName || memberName, userId });
}

/* index -1 adds a new item. Returns { error } without touching the state when invalid. */
export function saveItem(state, kind, index, draft) {
  const clean = { ...draft, name: String(draft.name ?? '').trim() };
  const error = validate(state, kind, index, clean);
  if (error) return { error };
  const h = HANDLERS[kind];
  if (index < 0) h.insert(state, clean); else h.update(state, index, clean);
  return {};
}

/* `counts`: the administrator's true usage counts (StateRepository.usageCounts), which include rows this user cannot see. */
export function removeItem(state, kind, index, counts = null) {
  const h = HANDLERS[kind];
  const name = h.nameAt(state, index);
  const used = h.usage(state, name, counts);
  if (used) return { error: t('collections.inUse', { name, count: used }) };
  h.remove(state, index);
  return {};
}

/* Deletes an event together with its expenses and payments. Returns how many of each were removed. */
export function removeEventCascade(state, index) {
  const name = state.events[index].name;
  const expenses = state.expenses.filter((e) => e.event === name).length;
  const payments = state.settlements.filter((x) => x.event === name).length;
  state.expenses = state.expenses.filter((e) => e.event !== name);
  state.settlements = state.settlements.filter((x) => x.event !== name);
  state.events.splice(index, 1);
  return { expenses, payments };
}

export function eventUsage(state, index, counts = null) {
  const name = state.events[index]?.name;
  const c = countOf(counts, 'events', name);
  if (c) return { expenses: c.expenses, payments: c.settlements, gifts: c.gifts };
  const gifts = state.expenses.filter((e) => e.event === name && (e.recipient || (e.delivery && e.delivery !== 'none'))).length;
  return {
    expenses: state.expenses.filter((e) => e.event === name).length,
    payments: state.settlements.filter((x) => x.event === name).length,
    gifts,
  };
}
