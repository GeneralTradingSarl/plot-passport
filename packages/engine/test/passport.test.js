import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as E from '../src/index.js';

const require = createRequire(import.meta.url);

function plotWithHistory(people = {}) {
  const p = E.createPlot({ name: 'Test plot', producer: { name: 'Ama Kouassi', country: 'CI' }, commodity: 'cocoa', geometry: { type: 'Polygon', coordinates: [E.rect(-5.95, 6.13, 100, 100, 0)] }, method: 'corners' }, { people, by: 'Agent One', ts: 1 });
  E.record(p, 'plot.neighbour', { name: 'Yao Koffi', side: 'north', status: 'agreed' }, { people, by: 'Agent One', ts: 2 });
  E.record(p, 'plot.witness', { name: 'Village chief', role: 'chief' }, { people, by: 'Agent One', ts: 3 });
  E.record(p, 'plot.consent', { grantee: 'Coop', purpose: 'EUDR', until: '2027-12-31' }, { people, by: 'Agent One', ts: 4 });
  return p;
}

test('events carry no names in format v2; names live in the people book', () => {
  const people = {};
  const p = plotWithHistory(people);
  const text = JSON.stringify(p);
  for (const n of ['Ama Kouassi', 'Yao Koffi', 'Village chief', 'Agent One']) assert.ok(!text.includes(n), n + ' leaked into the history');
  const st = E.derivePlot(p, people);
  assert.equal(st.producer.name, 'Ama Kouassi');
  assert.equal(st.neighbours[0].name, 'Yao Koffi');
  assert.equal(E.verifyChain(p).ok, true);
  assert.equal(Object.keys(people).length, 4);
});

test('every kind of tampering is detected with its reason', () => {
  const base = plotWithHistory({});
  const cases = [
    ['content', (p) => { p.events[1].data.status = 'disputed'; }],
    ['link', (p) => { p.events.splice(1, 1); p.events.forEach((e, i) => { e.seq = i + 1; }); }],
    ['sequence', (p) => { p.events[2].seq = 7; }],
    ['plot-id', (p) => { p.events[2].plot = 'PP-CI-XXXX-XXXX'; }],
    ['type', (p) => { p.events[2].type = 'plot.delete'; }],
    ['version-mix', (p) => { delete p.events[2].v; }]
  ];
  for (const [reason, change] of cases) {
    const p = JSON.parse(JSON.stringify(base));
    change(p);
    const r = E.verifyChain(p);
    assert.equal(r.ok, false, reason);
    assert.equal(r.reason, reason);
  }
});

test('a signed passport verifies offline, and any change is caught', async () => {
  const people = {};
  const p = plotWithHistory(people);
  const id = await E.generateIdentity({ name: 'Agent One', organisation: 'Zahia Coop' });
  const doc = await E.issuePassport(p, { identity: id, people });
  const ok = await E.verifyPassport(JSON.stringify(doc));
  assert.equal(ok.ok, true); assert.equal(ok.signature, 'valid'); assert.equal(ok.keyId, id.keyId);
  assert.equal(ok.plot.producer.name, 'Ama Kouassi');

  const summary = JSON.parse(JSON.stringify(doc)); summary.plot.areaHa = 9;
  assert.deepEqual((await E.verifyPassport(summary)).problems.map(x => x.code), ['v-summary', 'v-signature']);
  const issuer = JSON.parse(JSON.stringify(doc)); issuer.issuedAt = '2020-01-01T00:00:00Z';
  assert.equal((await E.verifyPassport(issuer)).signature, 'invalid');
  const cut = JSON.parse(JSON.stringify(doc)); cut.events.pop();
  assert.ok((await E.verifyPassport(cut)).problems.some(x => x.code === 'v-head'));
  const name = JSON.parse(JSON.stringify(doc)); const ref = Object.keys(name.people)[0]; name.people[ref].name = 'Someone else';
  const vn = await E.verifyPassport(name);
  assert.equal(vn.ok, true, 'a wrong name is ignored, not trusted');
  assert.ok(vn.problems.some(x => x.code === 'v-disclosure'));
  assert.equal(vn.people[ref], undefined);
});

test('erasing a person keeps the history and signature valid', async () => {
  const people = {};
  const p = plotWithHistory(people);
  const id = await E.generateIdentity({ name: 'Agent' });
  const witness = Object.keys(people).find(r => people[r].name === 'Village chief');
  assert.equal(E.erasePerson(people, witness), true);
  const doc = await E.issuePassport(p, { identity: id, people });
  const v = await E.verifyPassport(doc);
  assert.equal(v.ok, true);
  assert.equal(v.erased, 1);
  assert.equal(v.plot.witnesses[0].name, '');
});

test('a passport can disclose no names at all', async () => {
  const people = {};
  const p = plotWithHistory(people);
  const doc = await E.issuePassport(p, { people, disclose: false });
  assert.deepEqual(doc.people, {});
  assert.ok(!JSON.stringify(doc).includes('Ama'));
  assert.equal((await E.verifyPassport(doc)).ok, true);
});

test('format v1 passports from version 1.0.1 still verify, and v1 plots migrate to v2', async () => {
  const V1 = require('../../../legacy/v1/passport.js');
  const v1plot = V1.createPlot({ name: 'Old plot', producer: { name: 'Ama', country: 'CI' }, commodity: 'cocoa', geometry: { type: 'Polygon', coordinates: [E.rect(-5.95, 6.13, 80, 80, 0)] }, method: 'walk' }, { by: 'Agent', ts: 10 });
  V1.record(v1plot, 'plot.neighbour', { name: 'Yao', side: 'east', status: 'disputed' }, { by: 'Agent', ts: 11 });
  const v1id = await V1.generateIdentity('Agent', 'Coop');
  const v1doc = await V1.issuePassport(v1plot, v1id);
  const v = await E.verifyPassport(JSON.stringify(v1doc));
  assert.equal(v.ok, true); assert.equal(v.version, 1); assert.equal(v.signature, 'valid');
  assert.ok(v.issues.some(i => i.code === 'boundary-disputed'));
  const tampered = JSON.parse(JSON.stringify(v1doc)); tampered.plot.name = 'Changed';
  assert.equal((await E.verifyPassport(tampered)).ok, false);

  const people = {};
  const v2plot = E.migratePlot(v1plot, people);
  assert.equal(E.verifyChain(v2plot).version, 2);
  assert.equal(v2plot.id, v1plot.id);
  const st = E.derivePlot(v2plot, people);
  assert.equal(st.migratedFrom.head, v1plot.events[v1plot.events.length - 1].hash);
  assert.equal(st.neighbours[0].name, 'Yao');
  assert.equal(st.neighbours[0].status, 'disputed');
  assert.ok(Math.abs(st.areaHa - 0.64) < 0.005);
});

test('registers merge without a server: add, extend, ignore, conflict, refuse', () => {
  const people = {};
  const a = plotWithHistory(people);
  const reg = E.emptyRegister();
  reg.people = people;
  reg.plots.push(JSON.parse(JSON.stringify(a)));
  const longer = JSON.parse(JSON.stringify(a));
  E.record(longer, 'plot.note', { text: 'Re-checked' }, { people, ts: 5 });
  const other = E.createPlot({ name: 'Other', producer: { name: 'B', country: 'GH' } }, { people, ts: 6 });
  const broken = JSON.parse(JSON.stringify(other)); broken.id = 'PP-GH-BROK-EN00'; broken.events[0].data.name = 'Changed';
  const r1 = E.mergeInto(reg, { format: 'plot-passport-register', plots: [longer, other, broken], people });
  assert.deepEqual(r1.updated, [a.id]); assert.deepEqual(r1.added, [other.id]); assert.equal(r1.rejected.length, 1);
  const r2 = E.mergeInto(reg, { format: 'plot-passport-register', plots: [a, longer] });
  assert.deepEqual(r2.unchanged, [a.id, a.id]);
  const fork = JSON.parse(JSON.stringify(a));
  E.record(fork, 'plot.note', { text: 'A different change made offline' }, { people, ts: 7 });
  const r3 = E.mergeInto(reg, { format: 'plot-passport-register', plots: [fork] });
  assert.equal(r3.conflicts.length, 1); assert.equal(r3.conflicts[0].divergedAt, 6);
  const again = E.mergeInto(reg, { format: 'plot-passport-register', plots: [fork] });
  assert.equal(again.conflicts.length, 0, 'the same conflict is not added twice');
  const [c] = E.conflictsOf(reg);
  assert.equal(c.ours.events.length, 6); assert.equal(c.theirs.events.length, 6);
  const kept = E.resolveConflict(reg, c.theirs.localId, 'theirs', { people, by: 'Admin', decision: 'Field visit' });
  assert.equal(E.conflictsOf(reg).length, 0);
  assert.equal(kept.events[kept.events.length - 1].type, 'plot.merge');
  assert.equal(E.verifyChain(kept).ok, true);
  assert.equal(reg.plots.filter(p => p.id === a.id).length, 1);
});

test('merging is idempotent', () => {
  const reg = E.sampleRegister();
  const copy = JSON.parse(JSON.stringify(E.exportRegister(reg)));
  const target = E.emptyRegister();
  E.mergeInto(target, copy);
  const snapshot = JSON.stringify(target.plots);
  const r = E.mergeInto(target, copy);
  assert.equal(JSON.stringify(target.plots), snapshot);
  assert.equal(r.unchanged.length, reg.plots.length);
  assert.equal(Object.keys(target.people).length, Object.keys(reg.people).length);
});

test('a neighbour co-signs from their own phone through two QR codes', async () => {
  const people = {};
  const p = plotWithHistory(people);
  const yao = Object.keys(people).find(r => people[r].name === 'Yao Koffi');
  const neighbourPhone = await E.generateIdentity({ name: 'Yao' });
  const request = E.cosignRequest(p, { person: yao, people });
  const shown = E.readCosignRequest(request);
  assert.equal(shown.geometry.type, 'Polygon'); assert.equal(shown.person.name, 'Yao Koffi');
  const answer = await E.signCosign(neighbourPhone, request, {});
  await E.acceptCosign(p, answer, { people, by: 'Agent One', ts: 9 });
  const st = E.derivePlot(p, people);
  assert.equal(st.neighbours[0].cosigned, true);
  assert.equal(E.evidenceSummary(st).items.find(i => i.key === 'cosigned').ok, true);
  const doc = await E.issuePassport(p, { people });
  const v = await E.verifyPassport(doc);
  assert.equal(v.ok, true); assert.equal(v.cosigns[0].valid, true); assert.equal(v.cosigns[0].signerName, 'Yao Koffi');
  // A forged answer is refused.
  const forged = await E.signCosign(neighbourPhone, E.cosignRequest(plotWithHistory({})), {});
  await assert.rejects(() => E.acceptCosign(p, forged, { people }), /another plot/);
  // A co-signature edited inside a passport is caught.
  const bad = JSON.parse(JSON.stringify(doc));
  const ev = bad.events.find(e => e.type === 'plot.cosign');
  ev.data.signedAt = '2020-01-01T00:00:00Z';
  assert.equal((await E.verifyPassport(bad)).ok, false);
});

test('the QR code on the certificate is signed and checks offline', async () => {
  const people = {};
  const p = plotWithHistory(people);
  const id = await E.generateIdentity({ name: 'Agent One', organisation: 'Zahia Coop' });
  const doc = await E.issuePassport(p, { identity: id, people });
  const q = await E.compactPassport(doc, id);
  assert.ok(q.length < 600, 'fits in a printable QR code: ' + q.length);
  const r = await E.readCompactPassport('https://example.org/verify/#q=' + q);
  assert.equal(r.ok, true); assert.equal(r.valid, true); assert.equal(r.keyId, id.keyId);
  assert.equal(r.head, doc.head); assert.equal(r.plotId, p.id); assert.equal(r.issuer.organisation, 'Zahia Coop');
  const arr = JSON.parse(E.textFromB64url(q)); arr[4] = 99;
  const forged = await E.readCompactPassport(E.b64urlFromText(JSON.stringify(arr)));
  assert.equal(forged.valid, false); assert.equal(forged.ok, false);
  const unsigned = await E.readCompactPassport(await E.compactPassport(doc));
  assert.equal(unsigned.signed, false);
});

test('key directories: listed, revoked before or after signing, unknown', async () => {
  const org = await E.generateIdentity({ name: 'Zahia Coop' });
  const agent = await E.generateIdentity({ name: 'Agent One' });
  const dir = E.createDirectory({ name: 'Zahia Cocoa Cooperative', country: 'ci' });
  E.addKey(dir, { publicKey: agent.publicJwk, holder: 'Agent One', role: 'Field agent', added: '2026-11-01' });
  const signed = await E.signDirectory(dir, org);
  const check = await E.verifyDirectory(signed);
  assert.equal(check.ok, true); assert.equal(check.keyId, org.keyId);
  assert.equal(E.lookupKey(signed, agent.keyId, '2026-12-01').status, 'listed');
  assert.equal(E.lookupKey(signed, org.keyId).status, 'unknown');
  E.revokeKey(dir, agent.keyId, { date: '2026-12-10', reason: 'Phone lost' });
  const signed2 = await E.signDirectory(dir, org);
  assert.equal(E.lookupKey(signed2, agent.keyId, '2026-12-01T10:00:00Z').status, 'revoked-later');
  assert.equal(E.lookupKey(signed2, agent.keyId, '2026-12-11T10:00:00Z').status, 'revoked');
  const tampered = JSON.parse(JSON.stringify(signed2)); tampered.keys[0].revoked = undefined;
  assert.equal((await E.verifyDirectory(tampered)).ok, false);
  const people = {};
  const p = plotWithHistory(people);
  const doc = await E.issuePassport(p, { identity: agent, people, issuedAt: '2026-12-12T09:00:00Z' });
  const v = await E.verifyPassport(doc, { directory: signed2 });
  assert.equal(v.ok, false); assert.equal(v.directory.status, 'revoked');
});

test('dispute resolution keeps the dispute in the history', () => {
  const people = {};
  const p = plotWithHistory(people);
  E.record(p, 'plot.neighbour', { name: 'Konan Brou', side: 'east', status: 'disputed' }, { people, ts: 10 });
  let st = E.derivePlot(p, people);
  assert.ok(E.checkRecord(st).some(i => i.code === 'boundary-disputed'));
  const konan = st.neighbours.find(n => n.name === 'Konan Brou').ref;
  E.record(p, 'plot.dispute-resolve', { persons: [konan], outcome: 'agreed', decision: 'Agreed at the land committee meeting', reference: 'LC-2026-14' }, { people, ts: 11 });
  st = E.derivePlot(p, people);
  assert.ok(!E.checkRecord(st).some(i => i.code === 'boundary-disputed'));
  assert.equal(st.neighbours.find(n => n.ref === konan).resolved.outcome, 'agreed');
  assert.ok(p.events.some(e => e.type === 'plot.neighbour' && e.data.status === 'disputed'));
});

test('simulated captures can never be filed, and big re-measurements are flagged', () => {
  const people = {};
  const p = E.createPlot({ name: 'Training', producer: { name: 'A', country: 'CI' }, geometry: { type: 'Polygon', coordinates: [E.rect(-5.95, 6.13, 100, 100, 0)] }, method: 'simulated' }, { people });
  const st = E.derivePlot(p, people);
  assert.ok(E.checkRecord(st).some(i => i.code === 'simulated-capture' && i.level === 'error'));
  assert.equal(E.isReady(st), false);
  E.record(p, 'plot.geometry', { geometry: { type: 'Polygon', coordinates: [E.rect(-5.95, 6.13, 100, 140, 0)] }, method: 'walk' }, { people });
  const st2 = E.derivePlot(p, people);
  assert.ok(E.checkRecord(st2).some(i => i.code === 'area-changed' && i.params.pct === 40));
});

test('capture helpers: averaging, thinning, warm-up and vehicle speed', () => {
  const avg = E.averageFixes([{ lat: 6.13, lon: -5.95, acc: 4 }, { lat: 6.13002, lon: -5.95, acc: 20 }, { lat: 6.13001, lon: -5.95, acc: 4 }]);
  assert.ok(Math.abs(avg.lat - 6.130005) < 2e-6); assert.equal(avg.n, 3);
  const track = Array.from({ length: 50 }, (_, i) => ({ lat: 6.13 + i * 0.000005, lon: -5.95, acc: i < 5 ? 40 : 4, t: i * 1000 }));
  assert.ok(E.thinTrack(track, 3).length < 30);
  assert.equal(E.trimWarmup(track, 10)[0].acc, 4);
  assert.ok(E.medianSpeed(track) < 1);
  const car = track.map((f, i) => ({ ...f, lat: 6.13 + i * 0.0002 }));
  assert.ok(E.medianSpeed(car) > 3);
});
