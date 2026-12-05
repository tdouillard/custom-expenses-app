import { t } from '../../core/i18n.js';
import { fmtDate } from '../../core/format.js';

/* Every expense and payment, newest first, grouped by day and filterable by event and person. */
export const activityPage = () => ({
  event: '',
  person: '',
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },
  get items() {
    const { expenses, settlements } = this.$store.data.state;
    return [
      ...expenses.map((e) => ({ kind: 'expense', key: `e-${e.id}`, date: e.date || '', event: e.event, who: [e.paidBy, ...Object.keys(e.split || {}).filter((m) => e.split[m] > 0)], item: e })),
      ...settlements.map((s) => ({ kind: 'payment', key: `s-${s.id}`, date: s.date || '', event: s.event || '', who: [s.from, s.to], item: s })),
    ].filter((x) => (!this.event || x.event === this.event) && (!this.person || x.who.includes(this.person)))
      .sort((a, b) => b.date.localeCompare(a.date));
  },
  get groups() {
    const out = [];
    this.items.forEach((x) => {
      const last = out[out.length - 1];
      if (last && last.date === x.date) last.items.push(x);
      else out.push({ date: x.date, items: [x] });
    });
    return out;
  },
  dayLabel(d) { return d ? fmtDate(d) : t('activity.noDate'); },
  clear() { this.event = ''; this.person = ''; },
  edit(x) {
    if (x.kind === 'expense') this.$dispatch('open-expense', { id: x.item.id });
    else this.$dispatch('open-settle', { id: x.item.id });
  },
});
