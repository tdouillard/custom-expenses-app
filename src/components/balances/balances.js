import { computeBalances } from '../../core/logic.js';
import { t } from '../../core/i18n.js';

/* Overall balances: everyone across all events, broken down per event, plus the payments that settle everything. */
export const balancesPage = () => ({
  get nav() { return this.$store.nav; },
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },
  get standing() { return this.$store.data.standing('', this.nav.projected); },
  get events() { return this.$store.data.eventsByRecent; },
  /* One entry per member: overall balance, per-event balances and the payments not linked to an event. */
  get people() {
    const state = this.$store.data.state;
    const perEvent = this.events.map((ev) => ({ name: ev.name, date: ev.date, bal: computeBalances(state, { projected: this.nav.projected, event: ev.name }) }));
    return this.standing.rows.map((r) => {
      const loose = state.settlements.filter((s) => !s.event && (s.from === r.member || s.to === r.member));
      return {
        ...r,
        events: perEvent.map((e) => ({ name: e.name, date: e.date, balance: e.bal[r.member] ?? 0 })),
        loose: loose.length,
        looseValue: Math.round(loose.reduce((v, s) => v + (s.from === r.member ? s.amount : -s.amount), 0) * 100) / 100,
      };
    });
  },
  who(name) { return name === this.me ? t('common.you') : name; },
  record(tr) { this.$dispatch('open-settle', { from: tr.from, to: tr.to, amount: tr.amount, event: '' }); },
});
