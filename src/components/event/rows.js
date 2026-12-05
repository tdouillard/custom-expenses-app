import { t } from '../../core/i18n.js';
import { fmtDate } from '../../core/format.js';
import { DELIVERY_STEPS, NEXT_DELIVERY_LABEL, awaitingDelivery, deliveryInfo, deliveryStep, paymentInfo } from '../../core/expenses.js';

/* Helpers shared by the row templates of every page (exposed as $row). They return data and translation keys, never HTML. */
export const rowHelpers = {
  initials: (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?',
  /* Monogram colour (Pebble .pb-appicon reads --h). */
  hue: (name) => `--h:${[...String(name || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)}`,
  sign: (v) => (v > 0.004 ? 'amt-pos' : v < -0.004 ? 'amt-neg' : 'amt-zero'),
  balanceKey: (v) => (v > 0.004 ? 'balance.owed' : v < -0.004 ? 'balance.owes' : 'balance.settled'),
  delivery: deliveryInfo,
  payment: paymentInfo,
  awaiting: awaitingDelivery,
  steps: DELIVERY_STEPS,
  step: deliveryStep,
  nextKey: (e) => NEXT_DELIVERY_LABEL[e.delivery] || '',
  /* "You paid · 12 May 2024 · Noel · for Rita" (the event only when asked). */
  meta(e, me = '', withEvent = false) {
    return [
      t('row.paidBy', { name: e.paidBy === me ? t('common.you') : e.paidBy }),
      e.date ? fmtDate(e.date) : '',
      withEvent ? e.event : '',
      e.recipient ? t('share.forWhom', { name: e.recipient }) : '',
    ].filter(Boolean).join(' · ');
  },
  /* "12 May 2024 · Noel · Bank transfer" for a payment. */
  paymentMeta(s, withEvent = true) {
    return [s.date ? fmtDate(s.date) : '', withEvent ? (s.event || t('payments.noEvent')) : '', s.note].filter(Boolean).join(' · ');
  },
  /* Tags shown on an expense row: unpaid, then a pending delivery. Each tag: { key, tag }. */
  tags(e) {
    const out = [];
    if (e.due) out.push({ key: 'payment.due', tag: 'bad' });
    if (awaitingDelivery(e)) out.push({ key: deliveryInfo(e.delivery).label, tag: deliveryInfo(e.delivery).tag });
    return out;
  },
};
