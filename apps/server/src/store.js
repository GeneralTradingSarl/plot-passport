// Storage on SQLite (node:sqlite). The server keeps plot histories, which hold no names,
// and each organisation's people book as an encrypted box it cannot open.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';

const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
export const newToken = () => 'ppt_' + randomBytes(32).toString('base64url');

export function openStore(dataDir) {
  let file = ':memory:';
  if (dataDir && dataDir !== ':memory:') { mkdirSync(dataDir, { recursive: true }); file = join(dataDir, 'plot-passport.db'); }
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL, org TEXT NOT NULL REFERENCES orgs(id),
      label TEXT NOT NULL DEFAULT '', role TEXT NOT NULL CHECK (role IN ('admin', 'device')),
      created TEXT NOT NULL, revoked TEXT, last_used TEXT);
    CREATE TABLE IF NOT EXISTS plots (
      org TEXT NOT NULL REFERENCES orgs(id), local_id TEXT NOT NULL, id TEXT NOT NULL,
      conflict_of TEXT, head TEXT NOT NULL, count INTEGER NOT NULL, events TEXT NOT NULL,
      seq INTEGER NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (org, local_id));
    CREATE INDEX IF NOT EXISTS plots_seq ON plots (org, seq);
    CREATE INDEX IF NOT EXISTS plots_id ON plots (org, id);
    CREATE TABLE IF NOT EXISTS people (org TEXT PRIMARY KEY REFERENCES orgs(id), box TEXT NOT NULL, version INTEGER NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS counters (org TEXT PRIMARY KEY, seq INTEGER NOT NULL);
  `);
  const now = () => new Date().toISOString();
  const q = {
    orgInsert: db.prepare('INSERT INTO orgs (id, name, created) VALUES (?, ?, ?)'),
    org: db.prepare('SELECT * FROM orgs WHERE id = ?'),
    tokenInsert: db.prepare('INSERT INTO tokens (id, hash, org, label, role, created) VALUES (?, ?, ?, ?, ?, ?)'),
    tokenByHash: db.prepare('SELECT * FROM tokens WHERE hash = ? AND revoked IS NULL'),
    tokenUsed: db.prepare('UPDATE tokens SET last_used = ? WHERE id = ?'),
    tokens: db.prepare('SELECT id, label, role, created, revoked, last_used FROM tokens WHERE org = ? ORDER BY created'),
    tokenRevoke: db.prepare('UPDATE tokens SET revoked = ? WHERE id = ? AND org = ? AND revoked IS NULL'),
    plotsById: db.prepare('SELECT * FROM plots WHERE org = ? AND id = ?'),
    plotUpsert: db.prepare(`INSERT INTO plots (org, local_id, id, conflict_of, head, count, events, seq, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org, local_id) DO UPDATE SET conflict_of = excluded.conflict_of, head = excluded.head, count = excluded.count, events = excluded.events, seq = excluded.seq, updated = excluded.updated`),
    plotDelete: db.prepare('DELETE FROM plots WHERE org = ? AND local_id = ?'),
    pull: db.prepare('SELECT local_id, id, conflict_of, events, seq FROM plots WHERE org = ? AND seq > ? ORDER BY seq LIMIT ?'),
    stats: db.prepare('SELECT COUNT(*) AS plots, SUM(conflict_of IS NOT NULL) AS conflicts, MAX(seq) AS cursor FROM plots WHERE org = ?'),
    heads: db.prepare('SELECT local_id, head, count FROM plots WHERE org = ?'),
    seqInit: db.prepare('INSERT INTO counters (org, seq) VALUES (?, 0) ON CONFLICT (org) DO NOTHING'),
    seqNext: db.prepare('UPDATE counters SET seq = seq + 1 WHERE org = ? RETURNING seq'),
    peopleGet: db.prepare('SELECT box, version, updated FROM people WHERE org = ?'),
    peopleInsert: db.prepare('INSERT INTO people (org, box, version, updated) VALUES (?, ?, 1, ?)'),
    peopleUpdate: db.prepare('UPDATE people SET box = ?, version = version + 1, updated = ? WHERE org = ? AND version = ?')
  };
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  return {
    db,
    close: () => db.close(),
    tx,
    createOrg(name) {
      const id = 'org_' + randomBytes(6).toString('hex');
      return tx(() => {
        q.orgInsert.run(id, String(name).slice(0, 160), now());
        q.seqInit.run(id);
        const token = newToken();
        q.tokenInsert.run('tok_' + randomBytes(6).toString('hex'), hashToken(token), id, 'first admin', 'admin', now());
        return { org: id, adminToken: token };
      });
    },
    org: (id) => q.org.get(id),
    authenticate(token) {
      if (!token) return null;
      const row = q.tokenByHash.get(hashToken(token));
      if (row) q.tokenUsed.run(now(), row.id);
      return row || null;
    },
    createToken(org, label, role) {
      const token = newToken();
      const id = 'tok_' + randomBytes(6).toString('hex');
      q.tokenInsert.run(id, hashToken(token), org, String(label || '').slice(0, 120), role === 'admin' ? 'admin' : 'device', now());
      return { id, token };
    },
    tokens: (org) => q.tokens.all(org),
    revokeToken: (org, id) => q.tokenRevoke.run(now(), id, org).changes > 0,
    plotsById: (org, id) => q.plotsById.all(org, id),
    savePlot(org, p) {
      const seq = q.seqNext.get(org).seq;
      const head = p.events[p.events.length - 1].hash;
      q.plotUpsert.run(org, p.localId || p.id, p.id, p.conflictOf || null, head, p.events.length, JSON.stringify(p.events), seq, now());
      return seq;
    },
    deletePlot: (org, localId) => { q.seqNext.get(org); return q.plotDelete.run(org, localId).changes > 0; },
    pull: (org, since, limit) => q.pull.all(org, since, limit),
    stats: (org) => q.stats.get(org),
    heads: (org) => q.heads.all(org),
    people: (org) => q.peopleGet.get(org) || null,
    putPeople(org, box, version) {
      const text = JSON.stringify(box);
      if (!q.peopleGet.get(org)) {
        if (version) return { ok: false };
        q.peopleInsert.run(org, text, now());
        return { ok: true, version: 1 };
      }
      const r = q.peopleUpdate.run(text, now(), org, Number(version));
      return r.changes ? { ok: true, version: Number(version) + 1 } : { ok: false };
    }
  };
}
