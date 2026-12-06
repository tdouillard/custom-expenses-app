import { emptyState, eventNames } from '../core/state.js';
import { computeBalances, computeTotals, paidAndShare, round, suggestTransfers } from '../core/logic.js';
import { awaitingDelivery, isDelivered, sumAmounts } from '../core/expenses.js';
import { giftBoard, giftsOf } from '../core/gifts.js';
import { balanceLabel } from '../core/format.js';
import { t } from '../core/i18n.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

/* The app state plus everything derived from it. All writes go through commit(). */
export function createDataStore(repository) {
  return {
    state: emptyState(),
    users: [],
    loading: false,
    /* True once the state was loaded for the signed-in user (until then "not linked to a member" is not known yet). */
    loaded: false,
    error: '',
    /* Set by main.js: called when a request fails, so the auth store can notice a session that could not be refreshed. */
    onRequestError: null,

    get eventNames() { return eventNames(this.state); },
    userLabel(id) { const u = this.users.find((x) => x.id === id); return u ? (u.name || u.email || t('users.unnamed')) : ''; },
    /* Users not yet linked to a member (plus `keep`, the one already linked to the member being edited). */
    freeUsers(keep = '') {
      const taken = new Set(Object.values(this.state.memberUsers || {}));
      return this.users.filter((u) => u.id === keep || !taken.has(u.id));
    },
    /* Whether the figures may miss rows (the "partial view" note). Row security always limits non-administrators. For an
       administrator the true expense counts are known (admin store, from usage_counts): partial only when some are hidden.
       Hidden payments are not counted there, so an administrator may still miss those. */
    partial(isAdmin, adminEvents = [], event = '') {
      if (!isAdmin) return true;
      const events = event ? adminEvents.filter((e) => e.name === event) : adminEvents;
      const visible = event ? this.state.expenses.filter((e) => e.event === event).length : this.state.expenses.length;
      return events.reduce((n, e) => n + (e.expenseCount || 0), 0) > visible;
    },
    get balances() { return computeBalances(this.state, { projected: true }); },
    get balanceRows() {
      return this.state.members.map((member) => ({ member, balance: this.balances[member], label: balanceLabel(this.balances[member]) }));
    },
    get transfers() { return suggestTransfers(this.balances); },
    get totals() { return computeTotals(this.state); },

    /* The member that stands for the signed-in user (linked in the members list or the settings), if any. */
    memberOf(userId) {
      return Object.entries(this.state.memberUsers || {}).find(([, id]) => id === userId)?.[0] || '';
    },
    event(name) { return this.state.events.find((e) => e.name === name) || null; },
    isGiftEvent(name) { return this.event(name)?.type === 'gifts'; },
    isAnniversaryEvent(name) { return this.event(name)?.type === 'anniversary'; },
    /* Events, most recent first (undated last). */
    get eventsByRecent() {
      return [...this.state.events].sort((a, b) => (b.date || '0').localeCompare(a.date || '0') || a.name.localeCompare(b.name));
    },
    expensesOf(event) {
      return this.state.expenses.filter((e) => e.event === event)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(a.label).localeCompare(String(b.label)));
    },
    paymentsOf(event) {
      return this.state.settlements.filter((s) => (event === null ? !s.event : s.event === event))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    },
    /* Per-member figures for one event ('' = every event): balance, paid, share, and the payments that settle it. */
    standing(event = '', projected = false) {
      const balances = computeBalances(this.state, { projected, event });
      const { paid, share } = paidAndShare(this.state, { projected, event });
      const rows = this.state.members.map((member) => ({ member, balance: balances[member] ?? 0, paid: paid[member] ?? 0, share: share[member] ?? 0 }));
      return { balances, rows, transfers: suggestTransfers(balances) };
    },
    /* What an event card shows. `me` is the signed-in user's member name ('' when not linked). */
    eventSummary(name, me = '') {
      const expenses = this.state.expenses.filter((e) => e.event === name);
      const gift = this.isGiftEvent(name);
      const gifts = gift ? giftsOf(this.state, name) : [];
      const balances = computeBalances(this.state, { event: name });
      const { share } = paidAndShare(this.state, { event: name, projected: true });
      return {
        count: expenses.length,
        total: sumAmounts(expenses),
        myShare: me ? round(share[me] || 0) : 0,
        myBalance: me ? (balances[me] ?? 0) : 0,
        unpaid: expenses.filter((e) => e.due).length,
        awaiting: expenses.filter(awaitingDelivery).length,
        anniversary: this.event(name)?.type === 'anniversary',
        gift,
        gifts: gifts.length,
        delivered: gifts.filter(isDelivered).length,
      };
    },
    giftBoard(name, filter = 'all', me = '') { return giftBoard(this.state, name, filter, me); },

    /* True counts of what each event and member holds, hidden rows included. Administrators only: null otherwise. */
    async usageCounts() { return (await repository.usageCounts?.()) ?? null; },

    async load() {
      this.loading = true;
      this.error = '';
      try {
        this.state = await repository.load();
        this.loaded = true;
        this.users = await repository.users().catch(() => []);
      } catch (e) {
        this.error = t('app.loadError', { message: e.message });
        this.onRequestError?.(e);
      } finally {
        this.loading = false;
      }
    },

    reset() {
      this.state = emptyState();
      this.users = [];
      this.loaded = false;
      this.error = '';
    },

    /* Applies `mutate(state)` and saves. If it reports an error or saving fails, the previous state is restored. */
    async commit(mutate) {
      const snapshot = clone(this.state);
      const result = mutate(this.state) || {};
      if (result.error) {
        this.state = snapshot;
        return result;
      }
      this.error = '';
      try {
        await repository.save(this.state);
      } catch (e) {
        this.state = snapshot;
        this.error = t('app.saveError', { message: e.message });
        this.onRequestError?.(e);
        return { error: this.error };
      }
      return result;
    },
  };
}
