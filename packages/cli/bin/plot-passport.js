#!/usr/bin/env node
// Plot Passport command line: check, fix, export, verify, merge, qr, keygen, sample, rules.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createRequire } from 'node:module';
import * as E from '@plot-passport/engine';

const require = createRequire(import.meta.url);
E.setBorders(JSON.parse(readFileSync(require.resolve('@plot-passport/engine/borders.json'), 'utf8')));

const VERIFY_BASE = 'https://generaltradingsarl.github.io/plot-passport/#/verify?q=';
const HELP = `Plot Passport ${E.ENGINE_VERSION} (rules ${E.RULES_VERSION})

Usage: plot-passport <command> [options]

  check <file>              Check a GeoJSON, KML, GPX, CSV or WKT file against the EU rules.
  fix <file> -o <out>       Apply the safe repairs (and --fix swap,reorder-corners,... if asked)
                            and write a GeoJSON file for the EU Information System.
  export <file> --out <dir> Split into statements by country and commodity, under 25 MB
                            and the producer limits, one GeoJSON per statement.
  verify <passport.json>    Check a passport file, or a QR code text or verification link.
  merge <a.json> <b.json>   Merge two registers or passports into one (-o <out>).
  qr <passport.json>        Print the verification link for a passport (--key signs it).
  keygen <out.json>         Make a signing key (--name, --org). Keep the file secret.
  sample [-o file]          Write the demo file, with the mistakes that happen in real data.
  rules                     List every rule with its level.

Options:
  --lang en|fr     Language of messages (default en).
  --json           Print machine-readable JSON.
  --fix a,b        Repairs for fix and export: safe (default), swap, flip-lon, flip-lat, from-utm,
                   line-to-polygon, drop-holes, split-holes, despike, simplify, reorder-corners.
  --utm-zone N     UTM zone for from-utm (add --south in the southern hemisphere).
  --layout single  One producer per file: no ProducerName or ProducerCountry.
  --no-names       Leave producer names out of the EU file.
  --directory f    Signed key directory to check the issuer of a passport against.
`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o') out.o = argv[++i];
    else if (a.startsWith('--')) {
      const k = a.slice(2);
      if (['json', 'south', 'no-names', 'help', 'version'].includes(k)) out[k] = true;
      else out[k] = argv[++i];
    } else out._.push(a);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const lang = args.lang === 'fr' ? 'fr' : 'en';
const say = (s = '') => process.stdout.write(s + '\n');
const fail = (msg, code = 2) => { process.stderr.write('plot-passport: ' + msg + '\n'); process.exit(code); };
const read = (f) => { if (!f) fail('give a file.'); if (!existsSync(f)) fail('no such file: ' + f); return readFileSync(f, 'utf8'); };
const mark = { error: 'x', warning: '!', info: 'i' };
const fr = lang === 'fr';

function load(file) {
  try { return E.parseAny(read(file), basename(file)); } catch (e) { fail(e.message); }
}
function fixesFrom() {
  const list = String(args.fix || 'safe').split(',').map(s => s.trim()).filter(Boolean);
  const bad = list.filter(f => f !== 'safe' && !E.SAFE_FIXES.includes(f) && !E.REVIEWED_FIXES.includes(f));
  if (bad.length) fail('unknown repair: ' + bad.join(', '));
  return list;
}
function repairAll(plots) {
  const utm = args['utm-zone'] ? { zone: Number(args['utm-zone']), south: !!args.south } : undefined;
  return plots.map(p => E.repairPlot(p, fixesFrom(), { utm }));
}
const exportOpts = () => ({ layout: args.layout === 'single' ? 'single' : 'multi', producerNames: !args['no-names'] });

async function main() {
  const [cmd, ...rest] = args._;
  if (args.version) return say(E.ENGINE_VERSION);
  if (!cmd || args.help || cmd === 'help') return say(HELP);

  if (cmd === 'rules') {
    if (args.json) return say(JSON.stringify(E.RULES, null, 1));
    for (const r of E.RULES) say(`${mark[r.level]} ${r.code.padEnd(24)} ${r.kind.padEnd(6)} ${r.fix ? 'fix: ' + r.fix : ''}`);
    return;
  }

  if (cmd === 'check') {
    const parsed = load(rest[0]);
    const opts = { multiProducer: exportOpts().layout === 'multi', splitHolesOnExport: true };
    const per = parsed.plots.map(p => E.checkPlot(p, opts));
    const batch = E.checkBatch(parsed.plots);
    const report = E.fileReport(parsed.plots, exportOpts());
    const errors = per.reduce((s, l) => s + l.filter(i => i.level === 'error').length, 0) + batch.filter(i => i.level === 'error').length;
    if (args.json) {
      say(JSON.stringify({ format: parsed.format, rulesVersion: E.RULES_VERSION, plots: parsed.plots.map((p, i) => ({ name: p.name, issues: per[i].map(x => ({ ...x, message: E.describe(x, lang) })) })), batch: batch.map(x => ({ ...x, message: E.describe(x, lang) })), file: { bytes: report.bytes, producers: report.producers, issues: report.issues }, errors }, null, 1));
    } else {
      say(`${parsed.format}: ${parsed.plots.length} ${fr ? 'parcelle(s)' : 'plot(s)'}, ${E.fmtBytes(report.bytes)} ${fr ? 'au format UE' : 'as an EU file'}, ${report.producers} ${fr ? 'producteur(s)' : 'producer(s)'}`);
      parsed.problems.forEach(p => say(`  i ${p.code}${p.row ? ' (row ' + p.row + ')' : ''}`));
      parsed.plots.forEach((p, i) => {
        if (!per[i].length) return;
        say(`\n${i + 1}. ${p.name || '(no name)'}`);
        per[i].forEach(x => say(`   ${mark[x.level]} ${E.describe(x, lang)}${x.fix ? `  [${E.fixLabel(x.fix, lang)}]` : ''}`));
      });
      if (batch.length) { say('\n' + (fr ? 'Entre parcelles :' : 'Across plots:')); batch.forEach(x => say(`   ${mark[x.level]} ${E.describe(x, lang)}`)); }
      report.issues.forEach(x => say(`${mark[x.level]} ${E.describe(x, lang)}`));
      const ok = parsed.plots.length - per.filter(l => l.some(i => i.level === 'error')).length;
      say(`\n${ok}/${parsed.plots.length} ${fr ? 'parcelles prêtes pour le fichier UE' : 'plots ready for the EU file'}; ${errors} ${fr ? 'erreur(s)' : 'error(s)'}.`);
    }
    process.exitCode = errors ? 1 : 0;
    return;
  }

  if (cmd === 'fix') {
    const parsed = load(rest[0]);
    if (!args.o) fail('give an output file with -o.');
    const repaired = repairAll(parsed.plots);
    const plots = repaired.map(r => r.plot);
    writeFileSync(args.o, JSON.stringify(E.toEudrGeoJSON(plots, exportOpts())));
    const changes = repaired.reduce((s, r) => s + r.changes.length, 0);
    const left = plots.reduce((s, p) => s + E.checkPlot(p, { splitHolesOnExport: true }).filter(i => i.level === 'error').length, 0);
    if (args.json) say(JSON.stringify({ out: args.o, changes: repaired.map((r, i) => ({ plot: i + 1, changes: r.changes })), errorsLeft: left }));
    else {
      repaired.forEach((r, i) => r.changes.forEach(c => say(`${i + 1}. ${E.describeChange(c, lang)}`)));
      say(`${changes} ${fr ? 'correction(s)' : 'repair(s)'}; ${left} ${fr ? 'erreur(s) restante(s)' : 'error(s) left'}. ${fr ? 'Écrit' : 'Wrote'} ${args.o}`);
    }
    process.exitCode = left ? 1 : 0;
    return;
  }

  if (cmd === 'export') {
    const parsed = load(rest[0]);
    const dir = args.out || args.o || 'eudr-statements';
    mkdirSync(dir, { recursive: true });
    const plots = repairAll(parsed.plots).map(r => r.plot);
    const ready = plots.filter(p => !E.checkPlot(p, { splitHolesOnExport: true }).some(i => i.level === 'error'));
    const statements = E.planStatements(ready, exportOpts());
    const written = statements.map(s => {
      const file = join(dir, s.name + '.geojson');
      const text = JSON.stringify(E.toEudrGeoJSON(s.plots, exportOpts()));
      writeFileSync(file, text);
      return { file, plots: s.plots.length, producers: s.producers, bytes: Buffer.byteLength(text) };
    });
    if (args.json) say(JSON.stringify({ statements: written, leftOut: plots.length - ready.length }, null, 1));
    else {
      written.forEach(w => say(`${w.file}  ${w.plots} ${fr ? 'parcelles' : 'plots'}, ${w.producers} ${fr ? 'producteurs' : 'producers'}, ${E.fmtBytes(w.bytes)}`));
      if (plots.length > ready.length) say(`${plots.length - ready.length} ${fr ? 'parcelle(s) laissée(s) de côté : des erreurs restent (lancez check).' : 'plot(s) left out: errors remain (run check).'}`);
    }
    return;
  }

  if (cmd === 'verify') {
    const input = rest[0];
    if (!input) fail('give a passport file, a QR text or a link.');
    let directory;
    if (args.directory) directory = JSON.parse(read(args.directory));
    if (existsSync(input)) {
      const v = await E.verifyPassport(read(input), { directory });
      if (args.json) { const { doc, ...rest2 } = v; say(JSON.stringify(rest2, null, 1)); }
      else {
        say(v.ok ? (fr ? 'VALIDE' : 'VALID') : (fr ? 'NON VALIDE' : 'NOT VALID'));
        if (v.plot) say(`${v.plot.id}  ${v.plot.name}  ${E.fmtArea(v.plot.areaHa, lang)}  ${v.chain.count} ${fr ? 'entrées' : 'entries'}  ${fr ? 'code' : 'history code'} ${E.fingerprint(v.chain.head || '')}`);
        say(`${fr ? 'Signature' : 'Signature'}: ${v.signature}${v.keyId ? ' (' + v.keyId + ')' : ''}${v.issuer ? ', ' + [v.issuer.name, v.issuer.organisation].filter(Boolean).join(', ') : ''}`);
        if (v.directory) say(`${fr ? 'Annuaire' : 'Directory'}: ${v.directory.status} ${v.directory.holder || ''}`);
        v.cosigns && v.cosigns.forEach(c => say(`${fr ? 'Co-signature' : 'Co-signature'} ${c.signerName || c.keyId}: ${c.valid ? 'ok' : 'NOT VALID'}`));
        v.problems.forEach(p => say('x ' + E.describe(p, lang)));
        (v.issues || []).forEach(x => say(`${mark[x.level]} ${E.describe(x, lang)}`));
      }
      process.exitCode = v.ok ? 0 : 1;
    } else {
      const r = await E.readCompactPassport(input);
      if (args.json) say(JSON.stringify(r, null, 1));
      else if (!r.ok && r.problem) say(fr ? 'Ce n’est pas un code Plot Passport.' : 'This is not a Plot Passport code.');
      else say(`${r.valid === true ? (fr ? 'SIGNATURE VALIDE' : 'VALID SIGNATURE') : r.signed ? (fr ? 'SIGNATURE NON VALIDE' : 'SIGNATURE NOT VALID') : (fr ? 'NON SIGNÉ' : 'NOT SIGNED')}\n${r.plotId}  ${E.fmtArea(Number(r.areaHa), lang)}  ${r.country} ${r.commodity}  ${fr ? 'code' : 'history code'} ${r.historyCode}  ${r.count} ${fr ? 'entrées' : 'entries'}${r.keyId ? '\n' + (fr ? 'Clé' : 'Key') + ' ' + r.keyId + ' ' + [r.issuer.name, r.issuer.organisation].filter(Boolean).join(', ') : ''}`);
      process.exitCode = r.ok ? 0 : 1;
    }
    return;
  }

  if (cmd === 'merge') {
    if (rest.length < 2) fail('give two files to merge.');
    const reg = E.emptyRegister();
    const results = rest.map(f => { try { return E.mergeInto(reg, JSON.parse(read(f))); } catch (e) { fail(f + ': ' + e.message); } });
    const out = E.exportRegister(reg);
    if (args.o) writeFileSync(args.o, JSON.stringify(out));
    const sum = (k) => results.reduce((s, r) => s + r[k].length, 0);
    say(`${reg.plots.length} ${fr ? 'parcelles' : 'plots'}; ${sum('updated')} ${fr ? 'mises à jour' : 'updated'}, ${sum('conflicts')} conflict(s), ${sum('rejected')} ${fr ? 'refusée(s)' : 'rejected'}${args.o ? '. ' + (fr ? 'Écrit' : 'Wrote') + ' ' + args.o : ''}`);
    if (!args.o) say(JSON.stringify(out));
    return;
  }

  if (cmd === 'qr') {
    const doc = JSON.parse(read(rest[0]));
    let identity;
    if (args.key) {
      const k = JSON.parse(read(args.key));
      identity = await E.identityFromJwk(k.privateJwk, k);
    }
    const payload = await E.compactPassport(doc, identity);
    say(VERIFY_BASE + payload);
    return;
  }

  if (cmd === 'keygen') {
    const out = rest[0];
    if (!out) fail('give a file to write the key to.');
    if (existsSync(out)) fail(out + ' exists; refusing to overwrite a key.');
    const id = await E.generateIdentity({ name: args.name || '', organisation: args.org || '', extractable: true });
    writeFileSync(out, JSON.stringify({ format: 'plot-passport-key', name: id.name, organisation: id.organisation, keyId: id.keyId, publicJwk: id.publicJwk, privateJwk: id.privateJwk, createdAt: id.createdAt }, null, 1), { mode: 0o600 });
    say(`${fr ? 'Clé' : 'Key'} ${id.keyId} ${fr ? 'écrite dans' : 'written to'} ${out}. ${fr ? 'Gardez ce fichier secret.' : 'Keep this file secret.'}`);
    return;
  }

  if (cmd === 'sample') {
    const text = JSON.stringify(E.messyGeoJSON(), null, 1);
    if (args.o) { writeFileSync(args.o, text); say((fr ? 'Écrit ' : 'Wrote ') + args.o); } else say(text);
    return;
  }

  fail('unknown command: ' + cmd + '. Run plot-passport --help.');
}

main().catch(e => fail(e && e.message ? e.message : String(e), 2));
