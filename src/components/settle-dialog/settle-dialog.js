import { dialogMixin } from '../../core/dialog.js';
import { addSettlement, removeSettlement, today, updateSettlement } from '../../core/settlements.js';
import { t } from '../../core/i18n.js';

/* Bottom sheet to record, edit or delete a payment (reimbursement): who paid whom, how much, when, for which event. */
export const settleDialog = () => ({
  ...dialogMixin,
  form: { id: null, from: '', to: '', amount: '', date: '', event: '', note: '' },
  prefilled: false,
  confirming: false,
  trigger: null,

  get members() { return this.$store.data.state.members; },
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },
  /* A payment shows only to the two members it goes between (see sees_settlement in schema.sql): the translation key of the
     warning when it will not show to the user who records it, '' when it will. */
  get hiddenNote() {
    if (!this.me) return 'settle.hiddenNoMember';
    return this.form.from === this.me || this.form.to === this.me ? '' : 'settle.hiddenFromMe';
  },

  /* detail: { id } to edit, or { from, to, amount, event } to pre-fill (e.g. from a suggested payment). */
  open(detail = {}) {
    this.trigger = document.activeElement;
    const existing = detail.id ? this.$store.data.state.settlements.find((s) => s.id === detail.id) : null;
    if (existing) {
      this.form = { note: '', event: '', ...existing };
    } else {
      const from = detail.from || this.me || this.members[0] || '';
      const to = detail.to || this.members.find((m) => m !== from) || '';
      this.form = { id: null, from, to, amount: detail.amount ?? '', date: today(), event: detail.event || '', note: '' };
    }
    this.prefilled = !existing && !!detail.from;
    this.confirming = false;
    this.openDialog();
    this.$nextTick(() => this.$refs.dlg.querySelector('[name=amount]')?.focus());
  },

  async submit() {
    const isNew = !this.form.id;
    const result = await this.$store.data.commit((s) => (isNew ? addSettlement(s, this.form) : updateSettlement(s, this.form.id, this.form)));
    if (result.error) { this.error = result.error; return; }
    this.closeDialog();
    this.$store.nav.notify(isNew
      ? t('payments.recordedToast', { amount: this.$fmt.eur(parseFloat(this.form.amount)), from: this.form.from, to: this.form.to })
      : t('payments.savedToast'));
    this.refocus();
  },

  async remove() {
    const result = await this.$store.data.commit((s) => removeSettlement(s, this.form.id));
    if (result.error) { this.error = result.error; return; }
    this.closeDialog();
    this.$store.nav.notify(t('payments.deletedToast'));
    this.refocus();
  },

  refocus() {
    this.$nextTick(() => {
      const row = this.form.id && [...document.querySelectorAll(`[data-payment="${this.form.id}"]`)].find((el) => el.offsetParent !== null);
      const fallback = [...document.querySelectorAll('#add-expense, #add-expense-fab')].find((el) => el.offsetParent !== null);
      (row || (this.trigger?.isConnected && this.trigger.offsetParent !== null ? this.trigger : fallback))?.focus();
    });
  },
});
