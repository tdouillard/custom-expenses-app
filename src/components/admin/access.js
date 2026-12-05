import { t } from '../../core/i18n.js';

const blankRule = () => ({ app: '', effect: 'allow', role: 'member', expires: '' });

/* Access section of the administration page (platform admins only): app defaults, groups and members, per-user rules,
   domains. Every change is written at once through the platform RPCs, then the lists are reloaded. */
export const accessAdmin = () => ({
  apps: [],
  groups: [],
  users: [],
  domains: [],
  loaded: false,
  error: '',
  newGroupName: '',
  renames: {},
  groupRule: {},
  userRule: {},
  newDomain: { host: '', app: '', kind: 'app' },
  lastTxt: null,

  init() {
    if (this.$store.auth.isPlatformAdmin) this.refresh();
    this.$watch('$store.auth.isPlatformAdmin', (on) => { if (on) this.refresh(); });
  },

  get repo() { return this.$store.access; },

  async refresh() {
    try {
      Object.assign(this, await this.repo.overview());
      for (const g of this.groups) {
        this.renames[g.id] ??= g.name;
        this.groupRule[g.id] ??= blankRule();
      }
      for (const u of this.users) this.userRule[u.id] ??= blankRule();
      this.loaded = true;
    } catch (e) {
      this.error = t('app.loadError', { message: e.message });
    }
  },

  /* Runs one write, then reloads. Shows the error instead of throwing. */
  async run(action) {
    this.error = '';
    try {
      await action(this.repo);
    } catch (e) {
      this.error = t('app.actionError', { message: e.message });
    }
    await this.refresh();
  },

  appName(id) { return this.apps.find((a) => a.id === id)?.name || id; },
  roleLabel(role) { return role === 'admin' ? t('access.admin') : t('access.member'); },
  effectLabel(effect) { return effect === 'allow' ? t('access.allow') : t('access.deny'); },
  ruleText(r) {
    const when = r.expires_at ? ` · ${t('access.until', { date: String(r.expires_at).slice(0, 10) })}` : '';
    return `${this.appName(r.app_id)}: ${this.effectLabel(r.effect)}${r.effect === 'allow' ? ` (${this.roleLabel(r.role)})` : ''}${when}`;
  },
  accessText(user) {
    const parts = this.apps.filter((a) => user.access?.[a.id]).map((a) => `${a.name}: ${this.roleLabel(user.access[a.id])}`);
    return parts.length ? parts.join(' · ') : t('access.noAccess');
  },
  userLabel(u) { return u.name || u.email; },
  nonMembers(g) { return this.users.filter((u) => !g.members.some((m) => m.user_id === u.id)); },

  setDefault(app, access, role) { return this.run((r) => r.setAppDefault(app, access, role)); },

  createGroup() {
    const name = this.newGroupName.trim();
    if (!name) return;
    this.newGroupName = '';
    return this.run((r) => r.createGroup(name));
  },
  renameGroup(g) {
    const name = (this.renames[g.id] || '').trim();
    if (name && name !== g.name) return this.run((r) => r.renameGroup(g.id, name));
  },
  deleteGroup(g) {
    if (!confirm(t('access.confirmDeleteGroup', { name: g.name }))) return;
    return this.run((r) => r.deleteGroup(g.id));
  },
  addMember(g, userId) {
    if (!userId) return;
    return this.run((r) => r.addGroupMember(g.id, userId));
  },
  removeMember(g, userId) { return this.run((r) => r.removeGroupMember(g.id, userId)); },
  setGroupRule(g) {
    const f = this.groupRule[g.id];
    if (!f.app) return;
    return this.run((r) => r.setGroupRule(g.id, f.app, f.effect, f.role));
  },
  removeGroupRule(g, appId) { return this.run((r) => r.removeGroupRule(g.id, appId)); },

  setUserRule(u) {
    const f = this.userRule[u.id];
    if (!f.app) return;
    const expires = f.expires ? new Date(`${f.expires}T23:59:59`).toISOString() : null;
    return this.run((r) => r.setUserRule(u.id, f.app, f.effect, f.role, expires));
  },
  removeUserRule(u, appId) { return this.run((r) => r.removeUserRule(u.id, appId)); },

  async addDomain() {
    const f = this.newDomain;
    if (!f.host.trim()) return;
    this.error = '';
    try {
      this.lastTxt = await this.repo.addDomain(f.host, f.app, f.kind);
      this.newDomain = { host: '', app: '', kind: 'app' };
    } catch (e) {
      this.error = t('app.actionError', { message: e.message });
    }
    await this.refresh();
  },
  markVerified(d) { return this.run((r) => r.markDomainVerified(d.hostname)); },
});
