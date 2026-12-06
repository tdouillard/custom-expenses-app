import { COLLECTIONS } from '../../config/collections.js';
import { blankItem, eventUsage, listItems, removeEventCascade, removeItem, saveItem } from '../../core/collections.js';
import { dialogMixin } from '../../core/dialog.js';
import { norm, parseList } from '../../core/format.js';
import { eventStatus } from '../../core/event-status.js';
import { tabsForType } from '../../core/event-tabs.js';
import { locale } from '../../core/i18n.js';

const TAB_LABELS = {
  gifts: 'tabs.gifts', anniversary: 'tabs.anniversary', expenses: 'manage.tabExpenses', balances: 'tabs.balances', payments: 'manage.tabPayments',
};
const TYPE_LABELS = { regular: 'events.typeRegular', gifts: 'events.typeGifts', anniversary: 'events.typeAnniversary' };
const TYPE_OPTIONS = [
  { value: 'regular', label: 'events.typeRegular', desc: 'manage.descRegular' },
  { value: 'gifts', label: 'events.typeGifts', desc: 'manage.descGifts' },
  { value: 'anniversary', label: 'events.typeAnniversary', desc: 'manage.descAnniversary' },
];
const RECIPIENT_TITLES = { regular: 'manage.recipientsRegular', gifts: 'manage.recipientsGifts', anniversary: 'manage.recipientsAnniversary' };
const FILTERS = [
  { id: 'all', label: 'manage.filterAll' },
  { id: 'gifts', label: 'manage.filterGifts' },
  { id: 'anniversary', label: 'manage.filterAnniversary' },
];
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const clone = (v) => JSON.parse(JSON.stringify(v));

/* One popup that lists every item of a collection and edits one at a time. */
export const manageDialog = () => ({
  ...dialogMixin,
  kind: 'members',
  view: 'list',
  index: -1,
  draft: {},
  tagInputs: {},
  search: '',
  filter: 'all',
  TAB_LABELS,
  filters: FILTERS,
  typeOptions: TYPE_OPTIONS,
  direct: false, // opened straight on a new item (e.g. "New event"): closes after saving
  counts: null, // administrators: the server's true usage counts (hidden rows included), refreshed before each use

  get config() { return COLLECTIONS[this.kind]; },
  get rows() { return listItems(this.$store.data.state, this.kind, this.config.sortBy); },
  get extraFields() { return this.config.fields.filter((f) => f.key !== 'name'); },
  get eventRows() {
    const state = this.$store.data.state;
    const q = norm(this.search);
    return listItems(state, 'events', 'date')
      .filter(({ item }) => this.filter === 'all' || item.type === this.filter)
      .filter(({ item }) => !q || norm(item.name).includes(q) || item.recipients.some((r) => norm(r).includes(q)))
      .map((row) => ({ ...row, status: eventStatus(state, row.item) }));
  },
  get groups() {
    const today = todayIso();
    const upcoming = this.eventRows.filter((r) => r.item.date && r.item.date >= today);
    const past = this.eventRows.filter((r) => !(r.item.date && r.item.date >= today));
    return [
      { id: 'upcoming', label: 'manage.upcoming', rows: upcoming },
      { id: 'past', label: 'manage.past', rows: past.reverse() },
    ].filter((g) => g.rows.length);
  },
  get totalEvents() { return this.$store.data.state.events.length; },
  get attentionCount() {
    const state = this.$store.data.state;
    return state.events.filter((ev) => eventStatus(state, ev).attention).length;
  },
  get previewTabs() { return tabsForType(this.draft.type); },
  get recipientsTitle() { return RECIPIENT_TITLES[this.draft.type] || RECIPIENT_TITLES.regular; },
  get peopleChips() {
    const members = this.$store.data.state.members;
    const chosen = this.draft.recipients || [];
    return [
      ...members.map((name) => ({ name, member: true, on: chosen.includes(name) })),
      ...chosen.filter((n) => !members.includes(n)).map((name) => ({ name, member: false, on: true })),
    ];
  },
  get usage() { return this.editing ? eventUsage(this.$store.data.state, this.index, this.counts) : { expenses: 0, payments: 0, gifts: 0 }; },
  get usageText() {
    const u = this.usage;
    return this.$t('manage.usage', { expenses: u.expenses, gifts: u.gifts, payments: u.payments });
  },
  get editing() { return this.index >= 0; },

  open({ kind, add = false }) {
    this.kind = kind;
    this.view = 'list';
    this.direct = add;
    this.counts = null;
    if (add) this.add();
    this.openDialog();
    this.refreshCounts();
  },

  /* Row security hides rows even from administrators: only the server knows how much an event or member really holds. */
  async refreshCounts() {
    this.counts = this.$store.auth.isAdmin ? await this.$store.data.usageCounts() : null;
  },

  startEdit(index, item) {
    this.index = index;
    this.draft = clone(item);
    this.tagInputs = {};
    this.error = '';
    this.view = 'edit';
  },
  add() { this.startEdit(-1, blankItem(this.kind)); },
  back() {
    if (this.direct) { this.closeDialog(); return; }
    this.view = 'list'; this.error = '';
  },

  async save() {
    const isNew = this.index < 0;
    const result = await this.$store.data.commit((s) => saveItem(s, this.kind, this.index, this.draft));
    if (result.error) { this.error = result.error; return; }
    if (this.direct && isNew && this.kind === 'events') {
      const name = this.draft.name.trim();
      this.closeDialog();
      this.$store.nav.openEvent(name);
      this.$store.nav.notify(this.$t('events.createdToast', { name }));
      return;
    }
    this.back();
  },

  async remove() {
    if (!confirm(this.$t('collections.confirmDelete', { name: this.draft.name }))) return;
    await this.refreshCounts();
    const result = await this.$store.data.commit((s) => removeItem(s, this.kind, this.index, this.counts));
    if (result.error) this.error = result.error;
    else this.back();
  },

  typeLabel(type) { return TYPE_LABELS[type] || TYPE_LABELS.regular; },

  /* "25 December 2026 · in 20 days · 6 people" */
  meta(ev) {
    const parts = [];
    if (ev.date) {
      const days = Math.round((new Date(`${ev.date}T00:00:00`) - new Date(`${todayIso()}T00:00:00`)) / 86400000);
      parts.push(this.$fmt.fmtDate(ev.date), new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(days, 'day'));
    } else parts.push(this.$t('common.noDate'));
    parts.push(this.$t('manage.people', { count: ev.recipients.length }));
    return parts.join(' · ');
  },

  toggleRecipient(name) {
    const list = this.draft.recipients;
    const i = list.indexOf(name);
    if (i >= 0) list.splice(i, 1); else list.push(name);
  },
  selectAll() {
    this.$store.data.state.members.forEach((m) => { if (!this.draft.recipients.includes(m)) this.draft.recipients.push(m); });
  },

  async removeEvent() {
    await this.refreshCounts();
    if (!confirm(this.$t('manage.confirmDelete', { name: this.draft.name, expenses: this.usage.expenses, payments: this.usage.payments }))) return;
    const result = await this.$store.data.commit((s) => { removeEventCascade(s, this.index); return {}; });
    if (result.error) this.error = result.error;
    else this.back();
  },

  addTags(field) {
    const list = this.draft[field.key];
    parseList(this.tagInputs[field.key]).forEach((p) => {
      if (!list.some((x) => norm(x) === norm(p))) list.push(p);
    });
    this.tagInputs[field.key] = '';
  },
  removeTag(field, i) { this.draft[field.key].splice(i, 1); },

  pickUser(field) {
    const label = this.$store.data.userLabel(this.draft[field.key]);
    if (label) this.draft.name = label;
  },
});
