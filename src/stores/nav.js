/* Which page is shown. Pages: 'events' (home), 'event' (one event, with tabs), 'balances', 'activity', 'admin', 'account'.
   Event tabs: 'gifts' (gift-exchange events only), 'anniversary', 'expenses', 'balances', 'payments'. */
export function createNavStore(isGiftEvent, isAnniversaryEvent) {
  return {
    view: 'events',
    event: '',
    tab: 'expenses',
    projected: false,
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
    /* The main nav item that is "current" (an event page belongs to Events). */
    isCurrent(view) { return (this.view === 'event' ? 'events' : this.view) === view; },
    scrollTop() { document.querySelector('.pb-main')?.scrollTo({ top: 0 }); },
    reset() { Object.assign(this, { view: 'events', event: '', tab: 'expenses', projected: false, giftFilter: 'all' }); },
  };
}
