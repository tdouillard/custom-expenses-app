import { t } from '../core/i18n.js';

/* Admin lists: users / events / access. Whether the signed-in user is an administrator comes from the access token
   (auth store, `isAdmin`); the page shown lives in the nav store. */
export function createAdminStore(repository) {
  return {
    users: [],
    events: [],
    access: [],
    loading: false,
    error: '',

    hasAccess(eventId, userId) { return this.access.some((a) => a.event_id === eventId && a.user_id === userId); },
    eventsOf(userId) { return this.events.filter((e) => this.hasAccess(e.id, userId)); },
    usersOf(eventId) { return this.users.filter((u) => this.hasAccess(eventId, u.id)); },

    /* Loads the lists only for administrators. */
    async init(isAdmin) {
      if (isAdmin) await this.refresh();
    },

    reset() {
      Object.assign(this, { users: [], events: [], access: [], error: '' });
    },

    async refresh() {
      this.loading = true;
      try {
        Object.assign(this, await repository.overview());
      } catch (e) {
        this.error = t('app.loadError', { message: e.message });
      } finally {
        this.loading = false;
      }
    },

    /* Runs writes then reloads the lists once. Returns { error } on failure. */
    async run(action) {
      this.error = '';
      try {
        await action(repository);
      } catch (e) {
        this.error = t('app.actionError', { message: e.message });
        await this.refresh();
        return { error: this.error };
      }
      await this.refresh();
      return {};
    },
  };
}
