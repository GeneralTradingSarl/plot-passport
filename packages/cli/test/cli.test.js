import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '@plot-passport/engine';

const BIN = fileURLToPath(new URL('../bin/plot-passport.js', import.meta.url));
const run = (...a) => spawnSync(process.execPath, [BIN, ...a], { encoding: 'utf8' });
const dir = mkdtempSync(join(tmpdir(), 'pp-cli-'));

test('sample, check, fix, then check again', () => {
  const sample = join(dir, 'sample.geojson');
  assert.equal(run('sample', '-o', sample).status, 0);
  const c = run('check', sample, '--json');
  assert.equal(c.status, 1);
  const report = JSON.parse(c.stdout);
  assert.equal(report.plots.length, 13);
  assert.ok(report.errors >= 4);
  const fixed = join(dir, 'fixed.geojson');
  const f = run('fix', sample, '-o', fixed, '--fix', 'safe,swap,reorder-corners,despike', '--lang', 'fr');
  assert.match(f.stdout, /correction/);
  const after = JSON.parse(run('check', fixed, '--json').stdout);
  assert.ok(after.errors < report.errors, after.errors + ' < ' + report.errors);
  const pointErrors = after.plots.flatMap(p => p.issues).filter(i => i.level === 'error').map(i => i.code);
  assert.deepEqual([...new Set(pointErrors)], ['point-over-4ha'], 'only the error a person must decide remains');
});

test('export splits by country and commodity', () => {
  const sample = join(dir, 'sample2.geojson');
  run('sample', '-o', sample);
  const out = join(dir, 'statements');
  const r = run('export', sample, '--out', out, '--fix', 'safe,swap,reorder-corners', '--json');
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(out).sort();
  assert.deepEqual(files, ['eudr-ci-cocoa.geojson', 'eudr-ug-coffee.geojson']);
  const ci = JSON.parse(readFileSync(join(out, files[0]), 'utf8'));
  assert.ok(ci.features.every(f => f.properties.ProducerCountry === 'CI'));
});

test('keygen, qr and verify round trip', async () => {
  const key = join(dir, 'key.json');
  assert.equal(run('keygen', key, '--name', 'Agent', '--org', 'Coop').status, 0);
  assert.notEqual(run('keygen', key).status, 0, 'never overwrites a key');
  const k = JSON.parse(readFileSync(key, 'utf8'));
  const id = await E.identityFromJwk(k.privateJwk, k);
  const reg = E.sampleRegister();
  const doc = await E.issuePassport(reg.plots[0], { identity: id, people: reg.people });
  const file = join(dir, 'passport.json');
  writeFileSync(file, JSON.stringify(doc));
  const v = run('verify', file);
  assert.equal(v.status, 0, v.stdout); assert.match(v.stdout, /VALID/);
  const link = run('qr', file, '--key', key).stdout.trim();
  assert.match(link, /#\/verify\?q=/);
  const q = run('verify', link, '--lang', 'fr');
  assert.equal(q.status, 0); assert.match(q.stdout, /SIGNATURE VALIDE/);
  doc.plot.areaHa = 99;
  writeFileSync(file, JSON.stringify(doc));
  assert.equal(run('verify', file).status, 1);
});

test('merge two registers', () => {
  const reg = E.sampleRegister();
  const a = E.exportRegister({ ...reg, plots: reg.plots.slice(0, 5) });
  const b = E.exportRegister({ ...reg, plots: reg.plots.slice(3) });
  writeFileSync(join(dir, 'a.json'), JSON.stringify(a)); writeFileSync(join(dir, 'b.json'), JSON.stringify(b));
  const r = run('merge', join(dir, 'a.json'), join(dir, 'b.json'), '-o', join(dir, 'm.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, 'm.json'), 'utf8')).plots.length, 13);
});

test('help and unknown commands', () => {
  assert.match(run('--help').stdout, /Usage/);
  assert.equal(run('nope').status, 2);
  assert.match(run('rules').stdout, /self-intersection/);
});
