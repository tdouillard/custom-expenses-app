/* Home page: one card per event with its total, the user's share and balance, and what is still open. */
export const eventsPage = () => ({
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },
  get cards() {
    return this.$store.data.eventsByRecent.map((ev) => ({ ...ev, s: this.$store.data.eventSummary(ev.name, this.me) }));
  },
  get overall() {
    const data = this.$store.data;
    const { balances, transfers } = data.standing('', false);
    return {
      mine: this.me ? (balances[this.me] ?? 0) : 0,
      total: data.state.expenses.reduce((t, e) => t + e.amount, 0),
      open: transfers.length,
    };
  },
  youKey(v) { return v > 0.004 ? 'you.owed' : v < -0.004 ? 'you.owe' : 'you.settled'; },
  youTag(v) { return v > 0.004 ? 'ok' : v < -0.004 ? 'bad' : 'flat'; },
});
