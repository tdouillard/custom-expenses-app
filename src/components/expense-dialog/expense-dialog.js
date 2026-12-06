import { dialogMixin } from '../../core/dialog.js';
import { NEW_EVENT, applySplit, formFromExpense, onEventChanged, recipientOptions, splitTotal, submitExpense } from '../../core/expense-form.js';
import { round } from '../../core/logic.js';
import { DELIVERY_OPTIONS, DELIVERY_STEPS } from '../../core/expenses.js';
import { t } from '../../core/i18n.js';

/* Bottom sheet to add or edit an expense. The essentials come first; the rest sits under "More options".
   In a gift-exchange event, "Gift for" and the delivery step move up into the main form. */
export const expenseDialog = () => ({
  ...dialogMixin,
  NEW_EVENT,
  deliveries: DELIVERY_OPTIONS,
  giftSteps: DELIVERY_STEPS,
  form: null,
  confirming: false,
  more: false,
  trigger: null,

  get state() { return this.$store.data.state; },
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },
  get recipients() { return this.form ? recipientOptions(this.state, this.form) : []; },
  get splitTotal() { return this.form ? splitTotal(this.form) : 0; },
  get amount() { return round(parseFloat(this.form?.amount) || 0); },
  get splitMatches() { return this.splitTotal === this.amount; },
  /* True when saving would take the expense out of the signed-in user's view: it is for them, or they are left out of it
     while nobody else (payer or creator) keeps it visible to them. Mirrors expenses.sees_expense in schema.sql. */
  get hiddenFromMe() {
    if (!this.form) return false;
    /* Not linked to a member: nothing this user adds can appear in their view. */
    if (!this.me) return true;
    if (this.form.recipient === this.me) return true;
    const userId = this.$store.auth.user?.id;
    const creator = this.form.id ? this.state.expenses.find((e) => e.id === this.form.id)?.createdBy : userId;
    return this.form.paidBy !== this.me && !this.form.split[this.me]?.on && creator !== userId;
  },
  get gift() { return this.form && this.form.event !== NEW_EVENT && this.$store.data.isGiftEvent(this.form.event); },
  get people() { return this.form ? Object.keys(this.form.split).filter((m) => this.form.split[m].on) : []; },
  get title() {
    if (this.form?.id) return t('expense.edit');
    return this.form?.recipient && this.gift ? t('gifts.addFor', { name: this.form.recipient }) : t('expense.new');
  },
  /* "€33.34 each · 3 people" for an equal split. */
  get equalNote() {
    if (!this.people.length) return t('expense.pickPeople');
    const values = [...new Set(this.people.map((m) => this.form.split[m].amount))];
    const each = this.amount ? (values.length === 1 ? t('expense.each', { amount: this.$fmt.eur(values[0]) }) : this.people.map((m) => `${m} ${this.$fmt.eur(this.form.split[m].amount)}`).join(' · ')) : t('expense.equal');
    return `${each} · ${t('expense.peopleCount', { count: this.people.length })}`;
  },

  /* detail: { id } to edit, or { event, recipient } to pre-fill a new expense. */
  open(detail = {}) {
    this.trigger = document.activeElement;
    const existing = detail.id ? this.state.expenses.find((e) => e.id === detail.id) ?? null : null;
    this.form = formFromExpense(this.state, existing, { event: detail.event, recipient: detail.recipient, paidBy: this.me });
    this.confirming = false;
    this.more = !!existing && (!!existing.due || !!existing.comment || this.form.mode === 'custom'
      || (!this.$store.data.isGiftEvent(existing.event) && (!!existing.recipient || existing.delivery !== 'none')));
    this.openDialog();
    this.$nextTick(() => this.$refs.dlg.querySelector(existing ? '[name=label]' : '[name=amount]')?.focus());
  },

  recompute() { applySplit(this.form); },
  togglePerson(m) { this.form.split[m].on = !this.form.split[m].on; this.recompute(); },
  setMode(custom) { this.form.mode = custom ? 'custom' : 'equal'; this.recompute(); },

  onEventChange() {
    onEventChanged(this.state, this.form);
    this.recompute();
    if (this.form.recipient && !this.recipients.includes(this.form.recipient) && this.gift) this.form.recipient = '';
  },

  async submit() {
    if (!this.form.label.trim()) { this.error = t('expense.errLabel'); return; }
    const isNew = !this.form.id;
    const result = await this.$store.data.commit((s) => submitExpense(s, this.form));
    if (result.error) { this.error = result.error; return; }
    this.closeDialog();
    this.$store.nav.notify(isNew ? t('expense.addedToast', { name: this.form.label.trim(), event: result.event }) : t('expense.savedToast'));
    this.refocus(result.id);
  },

  async remove() {
    const id = this.form.id;
    const label = this.form.label;
    const result = await this.$store.data.commit((s) => { s.expenses = s.expenses.filter((x) => x.id !== id); });
    if (result.error) { this.error = result.error; return; }
    this.closeDialog();
    this.$store.nav.notify(t('expense.deletedToast', { name: label }));
    this.refocus(null);
  },

  /* Back to the row of the saved expense, else the control that opened the sheet, else the add button. */
  refocus(id) {
    this.$nextTick(() => {
      const row = id && [...document.querySelectorAll(`[data-edit="${id}"]`)].find((el) => el.offsetParent !== null);
      const fallback = [...document.querySelectorAll('#add-expense, #add-expense-fab')].find((el) => el.offsetParent !== null);
      (row || (this.trigger?.isConnected && this.trigger.offsetParent !== null ? this.trigger : fallback))?.focus();
    });
  },
});
