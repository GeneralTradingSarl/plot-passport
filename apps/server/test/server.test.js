import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '@plot-passport/engine';
import { createServer } from '../src/server.js';

let server, base, admin, device;
const call = async (method, path, { token, body, raw } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  return { status: r.status, data: await r.json() };
};

before(async () => {
  server = createServer({ dataDir: ':memory:', ratePerMin: 1000 });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  admin = server.store.createOrg('Test Coop').adminToken;
});
after(() => { server.close(); server.store.close(); });

test('health and rules are public', async () => {
  assert.equal((await call('GET', '/health')).data.ok, true);
  assert.ok((await call('GET', '/api/rules')).data.rules.length > 40);
});

test('tokens: admin creates a device token; a device cannot manage tokens', async () => {
  const r = await call('POST', '/api/org/tokens', { token: admin, body: { label: 'Phone 1', role: 'device' } });
  assert.equal(r.status, 200);
  device = r.data.token;
  assert.equal((await call('GET', '/api/org/tokens', { token: device })).status, 403);
  assert.equal((await call('GET', '/api/sync/state')).status, 401);
  assert.equal((await call('GET', '/api/sync/state', { token: 'ppt_wrong' })).status, 401);
});

test('push, pull, conflicts and resolution', async () => {
  const reg = E.sampleRegister();
  const push = await call('POST', '/api/sync/push', { token: device, body: { plots: reg.plots } });
  assert.equal(push.status, 200); assert.equal(push.data.added.length, 13);
  const again = await call('POST', '/api/sync/push', { token: device, body: { plots: reg.plots } });
  assert.equal(again.data.unchanged.length, 13);
  const longer = JSON.parse(JSON.stringify(reg.plots[0]));
  E.record(longer, 'plot.note', { text: 'Visited again' }, { people: reg.people });
  const fork = JSON.parse(JSON.stringify(reg.plots[0]));
  E.record(fork, 'plot.note', { text: 'Another phone, offline' }, { people: reg.people });
  assert.deepEqual((await call('POST', '/api/sync/push', { token: device, body: { plots: [longer] } })).data.updated, [longer.id]);
  const c = await call('POST', '/api/sync/push', { token: device, body: { plots: [fork] } });
  assert.equal(c.data.conflicts.length, 1);
  const broken = JSON.parse(JSON.stringify(fork)); broken.events[0].data.name = 'x';
  assert.equal((await call('POST', '/api/sync/push', { token: device, body: { plots: [broken] } })).data.rejected.length, 1);
  const pull = await call('GET', '/api/sync/pull?since=0', { token: device });
  assert.equal(pull.data.plots.length, 14);
  const conflict = pull.data.plots.find(p => p.conflictOf);
  assert.ok(conflict);
  const later = await call('GET', '/api/sync/pull?since=' + pull.data.cursor, { token: device });
  assert.equal(later.data.plots.length, 0);
  assert.equal((await call('POST', '/api/sync/resolve', { token: device, body: { localId: conflict.localId } })).status, 403);
  assert.equal((await call('POST', '/api/sync/resolve', { token: admin, body: { localId: conflict.localId } })).status, 200);
  const state = await call('GET', '/api/sync/state', { token: device });
  assert.equal(state.data.plots, 13); assert.equal(state.data.conflicts, 0);
  assert.ok(!JSON.stringify(pull.data).includes('Ama Kouassi'), 'the server never receives names');
});

test('people book: encrypted box with optimistic versions', async () => {
  const key = await E.deriveDataKey('correct horse battery staple', 'c2FsdHNhbHRzYWx0');
  const box = { salt: 'c2FsdHNhbHRzYWx0', ...(await E.encryptJSON(key, { p_x: { name: 'Ama', salt: 's' } })) };
  const first = await call('PUT', '/api/sync/people', { token: device, body: { box, version: 0 } });
  assert.equal(first.data.version, 1);
  assert.equal((await call('PUT', '/api/sync/people', { token: device, body: { box, version: 0 } })).status, 409);
  assert.equal((await call('PUT', '/api/sync/people', { token: device, body: { box, version: 1 } })).data.version, 2);
  const got = await call('GET', '/api/sync/people', { token: device });
  assert.deepEqual(await E.decryptJSON(key, got.data.box), { p_x: { name: 'Ama', salt: 's' } });
  assert.equal((await call('PUT', '/api/sync/people', { token: device, body: { box: { iv: 'x' }, version: 2 } })).status, 400);
});

test('public verify and check', async () => {
  const reg = E.sampleRegister();
  const id = await E.generateIdentity({ name: 'Agent' });
  const doc = await E.issuePassport(reg.plots[0], { identity: id, people: reg.people });
  const v = await call('POST', '/api/verify', { body: doc });
  assert.equal(v.data.ok, true); assert.equal(v.data.signature, 'valid');
  doc.plot.areaHa = 50;
  assert.equal((await call('POST', '/api/verify', { body: doc })).data.ok, false);
  const c = await call('POST', '/api/check?lang=fr', { raw: JSON.stringify(E.messyGeoJSON()) });
  assert.equal(c.data.plots.length, 13);
  assert.ok(c.data.plots.some(p => p.issues.some(i => i.code === 'self-intersection' && /croise/.test(i.message))));
  assert.equal((await call('POST', '/api/check', { raw: '%PDF-1.4' })).status, 422);
});

test('revoked tokens stop working', async () => {
  const { data } = await call('POST', '/api/org/tokens', { token: admin, body: { label: 'Lost phone' } });
  assert.equal((await call('GET', '/api/sync/state', { token: data.token })).status, 200);
  assert.equal((await call('POST', '/api/org/tokens/revoke', { token: admin, body: { id: data.id } })).status, 200);
  assert.equal((await call('GET', '/api/sync/state', { token: data.token })).status, 401);
});
