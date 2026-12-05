import test from 'node:test';
import assert from 'node:assert/strict';
import { AccessRepository, createAccessStore } from '../../src/services/access.js';

function fakeClient() {
  const calls = [];
  return { calls, rest: async (path, options) => { calls.push({ path, ...options }); return []; } };
}

test('every access call is a POST to a public RPC (schema public, not expenses)', async () => {
  const client = fakeClient();
  const repo = new AccessRepository(client);
  await repo.setAppDefault('expenses', 'allow', 'member');
  await repo.setUserRule('u1', 'library', 'deny', 'member', null);
  await repo.addDomain('library.example.com', '', 'app');
  assert.deepEqual(client.calls.map((c) => [c.path, c.method, c.schema]), [
    ['/rpc/access_set_app_default', 'POST', 'public'],
    ['/rpc/access_set_user_rule', 'POST', 'public'],
    ['/rpc/access_add_domain', 'POST', 'public'],
  ]);
  assert.deepEqual(client.calls[0].body, { app_id: 'expenses', access: 'allow', role: 'member' });
  assert.deepEqual(client.calls[1].body, { user_id: 'u1', app_id: 'library', effect: 'deny', role: 'member', expires_at: null });
  assert.deepEqual(client.calls[2].body, { host: 'library.example.com', app: null, domain_kind: 'app' });
});

test('overview loads the four lists', async () => {
  const client = fakeClient();
  const out = await new AccessRepository(client).overview();
  assert.deepEqual(Object.keys(out), ['apps', 'groups', 'users', 'domains']);
  assert.deepEqual(client.calls.map((c) => c.path).sort(), ['/rpc/access_list_apps', '/rpc/access_list_domains', '/rpc/access_list_groups', '/rpc/access_list_users']);
});

test('the store forwards to the repository with plain functions', async () => {
  const client = fakeClient();
  const store = createAccessStore(new AccessRepository(client));
  assert.equal(typeof store.createGroup, 'function');
  assert.equal(store.constructor, Object);
  await store.createGroup('family');
  assert.deepEqual(client.calls[0].body, { group_name: 'family' });
});
