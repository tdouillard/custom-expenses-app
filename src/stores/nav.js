/* Which page is shown. Pages: 'events' (home), 'event' (one event, with tabs), 'balances', 'activity', 'admin', 'settings'.
   Event tabs: 'gifts' (gift-exchange events only), 'anniversary', 'expenses', 'balances', 'payments'.
   `projected` is the "include unpaid expenses" switch of the balances; its default is the app setting (settings-config.js). */
export function createNavStore(isGiftEvent, isAnniversaryEvent, { includeUnpaid = false } = {}) {
  return {
    view: 'events',
    event: '',
    tab: 'expenses',
    projectedDefault: includeUnpaid,
    projected: includeUnpaid,
    both: false,
    giftFilter: 'all',
    message: '',
    timer: 0,

    /* Short confirmation shown at the bottom of the screen. */
    notify(text) {
      clearTimeout(this.timer);
      this.message = text;
      this.timer = setTimeout(() => { this.message = ''; }, 2800);
    },
    go(view) {
      this.view = view;
      this.scrollTop();
    },
    openEvent(name, tab = '') {
      this.event = name;
      this.tab = tab || (isGiftEvent(name) ? 'gifts' : isAnniversaryEvent(name) ? 'anniversary' : 'expenses');
      this.giftFilter = 'all';
      this.go('event');
    },
    /* The app setting changed: the balances follow it at once, and it is the default from now on. */
    setProjectedDefault(on) {
      this.projectedDefault = on;
      this.projected = on;
    },
    /* The main nav item that is "current" (an event page belongs to Events). */
    isCurrent(view) { return (this.view === 'event' ? 'events' : this.view) === view; },
    scrollTop() { document.querySelector('.pb-main')?.scrollTo({ top: 0 }); },
    reset() { Object.assign(this, { view: 'events', event: '', tab: 'expenses', projected: this.projectedDefault, giftFilter: 'all' }); },
  };
}
