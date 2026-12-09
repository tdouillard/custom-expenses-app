import { advanceDelivery, markPaid } from '../../core/gifts.js';
import { DELIVERY } from '../../core/expenses.js';
import { t } from '../../core/i18n.js';
import { tabsForType } from '../../core/event-tabs.js';

/* One event: Gifts (gift-exchange events), Expenses, Balances and Payments tabs. */
export const eventPage = () => ({
  get nav() { return this.$store.nav; },
  get data() { return this.$store.data; },
  get me() { return this.data.memberOf(this.$store.auth.user?.id); },
  get ev() { return this.data.event(this.nav.event); },
  get gift() { return this.ev?.type === 'gifts'; },
  get anniversary() { return this.ev?.type === 'anniversary'; },
  get summary() { return this.data.eventSummary(this.nav.event, this.me); },
  get tabs() {
    const labels = {
      gifts: t('tabs.gifts'),
      anniversary: t('tabs.anniversary'),
      expenses: t('tabs.expenses', { count: this.expenses.length }),
      balances: t('tabs.balances'),
      payments: t('tabs.payments', { count: this.payments.length }),
    };
    return tabsForType(this.ev?.type).map((id) => ({ id, label: labels[id] }));
  },
  get expenses() { return this.data.expensesOf(this.nav.event); },
  get payments() { return this.data.paymentsOf(this.nav.event); },
  get standing() { return this.data.standing(this.nav.event, this.nav.projected); },
  get unpaid() { return this.expenses.filter((e) => e.due); },
  get board() { return this.data.giftBoard(this.nav.event, this.nav.giftFilter, this.me); },
  get giftFilters() {
    const s = this.board.stats;
    return [
      { id: 'all', label: t('gifts.filterAll') },
      { id: 'unpaid', label: t('gifts.filterUnpaid', { count: s.unpaidCount }) },
      { id: 'undelivered', label: t('gifts.filterUndelivered', { count: s.undelivered }) },
      { id: 'todo', label: t('gifts.filterToOrder', { count: s.toOrder + s.uncovered }) },
    ];
  },

  init() {
    /* Leaves the Gifts tab when the event stops being a gift exchange, and the page when the event disappears. */
    this.$watch('$store.data.state', () => {
      if (this.nav.view !== 'event') return;
      if (!this.ev) this.nav.go('events');
      else if (!this.gift && this.nav.tab === 'gifts') this.nav.tab = 'expenses';
      else if (!this.anniversary && this.nav.tab === 'anniversary') this.nav.tab = 'expenses';
    });
  },

  setTab(id) { this.nav.tab = id; },
  /* "Show both" lists Expenses and Balances on one page whichever of the two is selected. */
  get splittable() { return this.nav.tab === 'expenses' || this.nav.tab === 'balances'; },
  shows(id) { return this.nav.tab === id || (this.nav.both && this.splittable && (id === 'expenses' || id === 'balances')); },
  shareEvent() { this.$dispatch('open-share', { event: this.nav.event }); },
  pct(n, d) { return d ? Math.round((n / d) * 100) : 0; },
  meter(n, d) { return `transform:scaleX(${d ? Math.min(1, n / d) : 0})`; },
  who(name) { return name === this.me ? t('common.you') : name; },

  addExpense() { this.$dispatch('open-expense', { event: this.nav.event }); },
  addGift(recipient) { this.$dispatch('open-expense', { event: this.nav.event, recipient }); },
  edit(e) { this.$dispatch('open-expense', { id: e.id }); },
  recordPayment(transfer = {}) { this.$dispatch('open-settle', { event: this.nav.event, ...transfer }); },
  editPayment(s) { this.$dispatch('open-settle', { id: s.id }); },
  importCsv() { this.$dispatch('open-import', { event: this.nav.event }); },

  /* Quick actions keep focus on the same gift (its edit button when the action button disappears). */
  async quick(e, action) {
    const label = e.label;
    const result = await this.data.commit((s) => (action === 'paid' ? markPaid(s, e.id) : advanceDelivery(s, e.id)));
    if (result.error) return;
    const step = this.data.state.expenses.find((x) => x.id === e.id)?.delivery;
    this.nav.notify(action === 'paid' ? t('gifts.paidToast', { name: label }) : t('gifts.stepToast', { name: label, step: t(DELIVERY[step]?.label || '') }));
    this.$nextTick(() => {
      const root = this.$root;
      (root.querySelector(`[data-quick="${action}"][data-id="${e.id}"]`) || root.querySelector(`[data-edit="${e.id}"]`) || root.querySelector('.tabs-seg button'))?.focus();
    });
  },
});
