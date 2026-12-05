/* Platform access administration: security definer RPCs in `public` (platform repo, supabase/admin.sql).
   They refuse every caller whose token has no app_access.platform = 'admin', so the UI only decides what to show. */
export class AccessRepository {
  constructor(client) {
    this.client = client;
  }

  #rpc(name, body = {}) {
    return this.client.rest(`/rpc/${name}`, { method: 'POST', schema: 'public', body });
  }

  async overview() {
    const [apps, groups, users, domains] = await Promise.all([
      this.#rpc('access_list_apps'),
      this.#rpc('access_list_groups'),
      this.#rpc('access_list_users'),
      this.#rpc('access_list_domains'),
    ]);
    return { apps, groups, users, domains };
  }

  setAppDefault(appId, access, role) { return this.#rpc('access_set_app_default', { app_id: appId, access, role }); }

  createGroup(groupName) { return this.#rpc('access_create_group', { group_name: groupName }); }
  renameGroup(groupId, groupName) { return this.#rpc('access_rename_group', { group_id: groupId, group_name: groupName }); }
  deleteGroup(groupId) { return this.#rpc('access_delete_group', { group_id: groupId }); }
  addGroupMember(groupId, memberId) { return this.#rpc('access_add_group_member', { group_id: groupId, member_id: memberId }); }
  removeGroupMember(groupId, memberId) { return this.#rpc('access_remove_group_member', { group_id: groupId, member_id: memberId }); }
  setGroupRule(groupId, appId, effect, role) { return this.#rpc('access_set_group_rule', { group_id: groupId, app_id: appId, effect, role }); }
  removeGroupRule(groupId, appId) { return this.#rpc('access_remove_group_rule', { group_id: groupId, app_id: appId }); }

  setUserRule(userId, appId, effect, role, expiresAt) {
    return this.#rpc('access_set_user_rule', { user_id: userId, app_id: appId, effect, role, expires_at: expiresAt || null });
  }
  removeUserRule(userId, appId) { return this.#rpc('access_remove_user_rule', { user_id: userId, app_id: appId }); }

  addDomain(host, app, kind) { return this.#rpc('access_add_domain', { host, app: app || null, domain_kind: kind }); }
  markDomainVerified(host) { return this.#rpc('access_mark_domain_verified', { host }); }
}

/* Alpine wraps stores in reactive proxies, which breaks private fields of the client. The store therefore only holds
   plain functions that forward to the repository (same idea as createAdminStore). */
export function createAccessStore(repository) {
  const store = {};
  for (const name of Object.getOwnPropertyNames(AccessRepository.prototype)) {
    if (name !== 'constructor') store[name] = (...args) => repository[name](...args);
  }
  return store;
}
