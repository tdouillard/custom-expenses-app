import { newId } from '../core/expenses.js';

/* Administration calls: profiles, events and who may access which event. Only admins pass RLS for most of these.
   Administrator status is not stored in profiles any more (it is an app_access role, managed by the platform). */
export class AdminRepository {
  constructor(client) {
    this.client = client;
  }

  async overview() {
    const [users, events, access, usage] = await Promise.all([
      this.client.rest('/profiles?select=id,email,name&order=email', { schema: 'public' }),
      this.client.rest('/events?select=id,name,date,recipients&order=name'),
      this.client.rest('/event_access?select=event_id,user_id'),
      /* Row security hides gifts for the administrator and payments they are not part of: the server counts every row. */
      this.client.rest('/rpc/usage_counts', { method: 'POST', body: {} }).catch(() => null),
    ]);
    const counts = {};
    if (usage) usage.events.forEach((e) => { counts[e.id] = e.expenses; });
    else (await this.client.rest('/expenses?select=id,event_id')).forEach((x) => { counts[x.event_id] = (counts[x.event_id] || 0) + 1; });
    return { users, events: events.map((e) => ({ ...e, expenseCount: counts[e.id] || 0 })), access };
  }

  createUser(email, password) { return this.client.createUser(email, password); }

  setName(userId, name) {
    return this.client.rest(`/profiles?id=eq.${userId}`, { method: 'PATCH', schema: 'public', headers: { Prefer: 'return=minimal' }, body: { name } });
  }

  grant(eventId, userId) {
    return this.client.rest('/event_access?on_conflict=event_id,user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: { event_id: eventId, user_id: userId },
    });
  }

  revoke(eventId, userId) {
    return this.client.rest(`/event_access?event_id=eq.${encodeURIComponent(eventId)}&user_id=eq.${userId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  }

  saveEvent({ id, name, date, recipients }) {
    return this.client.rest('/events?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: { id: id || newId(), name, date: date || '', recipients: recipients || [] },
    });
  }

  deleteEvent(id) {
    return this.client.rest(`/events?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  }
}
