/* In-memory fake of the Supabase endpoints the app calls (auth + shared tables).
   `db.state` exposes the tables in the app's state shape, for seeding and assertions.
   `access` is the `app_access` claim of the signed-in user's token (default: member of expenses, or admin with `admin`).
   `platform: true` also makes the user an administrator of the platform (app_access.platform), and `db.access` holds the
   fake platform access data served by the access_* RPCs (apps, groups, users, domains); `db.rpc` logs those calls.
   `db.calls` logs the calls to rename_member and usage_counts (administrator-only SQL functions of this app).
   `db.requests` logs every PostgREST call with the schema headers it was sent with.
   `user` is the signed-in user ({ id, email }). `shared` (another fake's `db.tables`) lets a second page sign in as another user
   on the same database. Like the row policies, expenses and payments are served only as they are visible to the user's member
   (see visibleRow). `db.state` shows everything the database holds.
   Like the policies, only an administrator of expenses may insert, update or delete members (403 otherwise), and the
   administrator-only functions rename_member and usage_counts see every row, hidden ones included. */
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
/* Unsigned token: the app only reads its payload (the database enforces access). */
export const fakeToken = (payload) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.fake`;

export async function fakeSupabase(page, { admin = false, platform = false, access = { expenses: admin ? 'admin' : 'member', ...(platform ? { platform: 'admin' } : {}) }, user = { id: 'u1', email: 'me@example.com' }, shared = null, signedIn = true } = {}) {
  const t = shared || { members: [], events: [], expenses: [], settlements: [], event_access: [] };
  const db = { saves: 0, requests: [], calls: [] };
  const session = {
    access_token: fakeToken({ sub: user.id, email: user.email, role: 'authenticated', app_access: access }),
    refresh_token: 'ref',
    expires_in: 3600,
    user,
  };
  /* The Hub kit's session (sign-in through the Hub, see vendor/hub-kit/client.js), kept in localStorage of this origin.
     Seeded once per tab: after a sign-out the page stays signed out on reload. */
  const hubSession = { access_token: session.access_token, refresh_token: 'ref', expires_at: Math.floor(Date.now() / 1000) + 3600, user, via: 'oauth' };
  await page.addInitScript(({ value }) => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    if (value) localStorage.setItem('expenses.hub-session', JSON.stringify(value));
  }, { value: signedIn ? hubSession : null });
  let seq = 0;

  const access_ = {
    apps: [
      { id: 'expenses', name: 'Expenses', default_access: 'deny', default_role: 'member' },
      { id: 'library', name: 'Library', default_access: 'allow', default_role: 'member' },
      { id: 'platform', name: 'Platform admin', default_access: 'deny', default_role: 'member' },
    ],
    groups: [{ id: 'g0', name: 'family', members: [{ user_id: 'u1', email: user.email, name: '' }], rules: [{ app_id: 'expenses', effect: 'allow', role: 'member' }] }],
    users: [{ id: 'u1', email: user.email, name: '', rules: [] }, { id: 'u2', email: 'ana@example.com', name: 'Ana', rules: [] }],
    domains: [],
  };
  db.access = access_;
  db.rpc = [];
  const resolve = (u) => {
    const out = {};
    for (const a of access_.apps) {
      const rule = u.rules.find((r) => r.app_id === a.id);
      const groupRule = access_.groups.filter((g) => g.members.some((m) => m.user_id === u.id)).flatMap((g) => g.rules).find((r) => r.app_id === a.id);
      if (rule) { if (rule.effect === 'allow') out[a.id] = rule.role; } else if (groupRule) { if (groupRule.effect === 'allow') out[a.id] = groupRule.role; } else if (a.default_access === 'allow') out[a.id] = a.default_role;
    }
    return out;
  };
  const accessRpc = (name, b) => {
    const group = () => access_.groups.find((g) => g.id === b.group_id);
    const person = (id) => access_.users.find((u) => u.id === id);
    const upsert = (list, key, row) => { const i = list.findIndex((r) => r[key] === row[key]); if (i >= 0) list[i] = row; else list.push(row); };
    switch (name) {
      case 'access_list_apps': return access_.apps;
      case 'access_list_groups': return access_.groups;
      case 'access_list_users': return access_.users.map((u) => ({ ...u, access: resolve(u) }));
      case 'access_list_domains': return access_.domains;
      case 'access_set_app_default': Object.assign(access_.apps.find((a) => a.id === b.app_id), { default_access: b.access, default_role: b.role }); return null;
      case 'access_create_group': access_.groups.push({ id: `g${++seq}`, name: b.group_name, members: [], rules: [] }); return null;
      case 'access_rename_group': group().name = b.group_name; return null;
      case 'access_delete_group': access_.groups = access_.groups.filter((g) => g.id !== b.group_id); return null;
      case 'access_add_group_member': { const p = person(b.member_id); upsert(group().members, 'user_id', { user_id: p.id, email: p.email, name: p.name }); return null; }
      case 'access_remove_group_member': group().members = group().members.filter((m) => m.user_id !== b.member_id); return null;
      case 'access_set_group_rule': upsert(group().rules, 'app_id', { app_id: b.app_id, effect: b.effect, role: b.role }); return null;
      case 'access_remove_group_rule': group().rules = group().rules.filter((r) => r.app_id !== b.app_id); return null;
      case 'access_set_user_rule': upsert(person(b.user_id).rules, 'app_id', { app_id: b.app_id, effect: b.effect, role: b.role, expires_at: b.expires_at }); return null;
      case 'access_remove_user_rule': person(b.user_id).rules = person(b.user_id).rules.filter((r) => r.app_id !== b.app_id); return null;
      case 'access_add_domain': {
        const row = { hostname: b.host, app_id: b.app, kind: b.domain_kind, verified_at: null, txt_name: `_platform-verify.${b.host}`, txt_value: 'f'.repeat(64) };
        access_.domains.push(row);
        return { hostname: row.hostname, txt_name: row.txt_name, txt_value: row.txt_value };
      }
      case 'access_mark_domain_verified': access_.domains.find((d) => d.hostname === b.host).verified_at = '2026-01-01T00:00:00Z'; return null;
      default: throw new Error(`unknown rpc ${name}`);
    }
  };

  Object.defineProperty(db, 'tables', { value: t });
  /* What the administrator-only SQL functions do, on every row. */
  const usageCounts = () => ({
    events: t.events.map((e) => {
      const rows = t.expenses.filter((x) => x.event_id === e.id);
      return {
        id: e.id,
        name: e.name,
        expenses: rows.length,
        gifts: rows.filter((x) => x.data.recipient || (x.data.delivery && x.data.delivery !== 'none')).length,
        settlements: t.settlements.filter((s) => s.data.event === e.name).length,
      };
    }),
    members: t.members.map((m) => ({
      name: m.name,
      expenses: t.expenses.filter((x) => x.data.paidBy === m.name || x.data.recipient === m.name || (x.data.split?.[m.name] || 0) > 0).length,
      settlements: t.settlements.filter((s) => [s.data.from, s.data.to].includes(m.name)).length,
    })),
  });
  const renameMember = (from, to) => {
    t.members.find((m) => m.name === from).name = to;
    t.expenses.forEach(({ data }) => {
      if (data.paidBy === from) data.paidBy = to;
      if (data.recipient === from) data.recipient = to;
      if (data.split && from in data.split) { data.split[to] = data.split[from]; delete data.split[from]; }
    });
    t.events.forEach((e) => { e.recipients = (e.recipients || []).map((r) => (r === from ? to : r)); });
    t.settlements.forEach(({ data }) => {
      if (data.from === from) data.from = to;
      if (data.to === from) data.to = to;
    });
  };
  const visibleRow = (table, r) => {
    const me = t.members.find((m) => m.user_id === user.id)?.name;
    if (!me) return false;
    if (table === 'settlements') return [r.data.from, r.data.to].includes(me);
    return r.data.recipient !== me && (r.data.paidBy === me || (r.data.split?.[me] || 0) > 0 || r.created_by === user.id);
  };
  Object.defineProperty(db, 'state', {
    get() {
      const names = new Map(t.events.map((e) => [e.id, e.name]));
      return {
        members: t.members.map((m) => m.name),
        events: t.events.map(({ id, ...e }) => e),
        expenses: t.expenses.map((x) => ({ ...x.data, id: x.id, event: names.get(x.event_id) })),
        settlements: t.settlements.map((x) => x.data),
      };
    },
    set(state) {
      const ids = new Map();
      const linked = state.memberUsers ?? { [(state.members || [])[0]]: user.id };
      t.members = (state.members || []).map((name) => ({ name, user_id: linked[name] ?? null }));
      t.events = (state.events || []).map((e) => {
        const ev = typeof e === 'string' ? { name: e, date: '', recipients: [] } : { date: '', recipients: [], ...e };
        ids.set(ev.name, `ev${++seq}`);
        return { ...ev, id: ids.get(ev.name) };
      });
      t.expenses = (state.expenses || []).map(({ id, event, ...data }) => ({ id, event_id: ids.get(event), data }));
      t.settlements = (state.settlements || []).map((data, i) => ({ id: `s${i}`, data }));
    },
  });

  /* The Hub kit's token renewal (form body, at the OAuth token endpoint) returns the same session; the user endpoint returns
     the user; logout is accepted. The authorize endpoint is a navigation to the Hub: tests intercept it themselves. */
  await page.route('**/auth/v1/**', async (route) => {
    const url = route.request().url();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/oauth/token')) return json(200, session);
    if (url.includes('/auth/v1/user')) return json(200, user);
    return json(204, null);
  });

  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split('/').pop();
    const headers = req.headers();
    db.requests.push({ table, method: req.method(), acceptProfile: headers['accept-profile'], contentProfile: headers['content-profile'] });
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (table.startsWith('access_')) {
      // The real functions refuse anyone but a platform administrator.
      if (access.platform !== 'admin') return json(403, { code: '42501', message: 'forbidden' });
      const body = req.postDataJSON() || {};
      db.rpc.push({ name: table, body });
      const result = accessRpc(table, body);
      return result === null ? route.fulfill({ status: 204, body: '' }) : json(200, result);
    }
    if (req.method() === 'GET') {
      if (table === 'profiles') return json(200, [{ id: user.id, email: user.email, name: '' }]);
      if (table === 'expenses' || table === 'settlements') return json(200, (t[table] || []).filter((r) => visibleRow(table, r)));
      return json(200, t[table] || []);
    }
    if (table === 'user_directory') return json(200, [{ id: user.id, name: '', email: user.email }]);
    const forbidden = () => json(403, { code: '42501', message: 'new row violates row-level security policy' });
    if (table === 'usage_counts' || table === 'rename_member') {
      db.calls.push({ name: table, body: req.postDataJSON() || {} });
      if (access.expenses !== 'admin') return forbidden();
      if (table === 'usage_counts') return json(200, usageCounts());
      const { old_name: from, new_name: to } = req.postDataJSON();
      if (!t.members.some((m) => m.name === from) || t.members.some((m) => m.name === to)) return json(400, { code: '22023', message: 'cannot rename' });
      renameMember(from, to);
      return route.fulfill({ status: 204, body: '' });
    }
    if (table === 'members' && access.expenses !== 'admin') return forbidden();
    db.saves += 1;
    if (req.method() === 'POST') {
      const key = table === 'members' ? 'name' : 'id';
      for (const row of [req.postDataJSON()].flat()) {
        const i = t[table].findIndex((r) => r[key] === row[key]);
        if (i >= 0) t[table][i] = { ...t[table][i], ...row };
        else t[table].push(table === 'expenses' ? { ...row, created_by: user.id } : row);
      }
    } else if (req.method() === 'DELETE') {
      const [column, filter] = [...url.searchParams.entries()][0];
      const values = [...filter.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
      t[table] = t[table].filter((r) => !values.includes(r[column]));
    }
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/storage/v1/**', (route) => {
    const removed = route.request().method() === 'DELETE';
    return route.fulfill({ status: removed ? 200 : 400, contentType: 'application/json', body: JSON.stringify(removed ? [] : { message: 'Object not found' }) });
  });
  return db;
}

/* Opens the app. The session is already in place (see fakeSupabase), so there is no sign-in form to fill. */
export async function login(page) {
  await page.goto('/');
}
