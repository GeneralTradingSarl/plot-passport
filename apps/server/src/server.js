// Plot Passport server: sync between devices of one organisation, plus public
// verification and file checks. node:http and node:sqlite only.
//
// Environment: PORT (8787), HOST (0.0.0.0), DATA_DIR (./data), CORS_ORIGIN (*),
// MAX_BODY_MB (30), RATE_PER_MIN (120 public requests a minute per address).
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as E from '@plot-passport/engine';
import { openStore } from './store.js';

const require = createRequire(import.meta.url);
E.setBorders(JSON.parse(readFileSync(require.resolve('@plot-passport/engine/borders.json'), 'utf8')));

class HttpError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code; } }

export function createServer(opts = {}) {
  const store = opts.store || openStore(opts.dataDir ?? process.env.DATA_DIR ?? './data');
  const maxBody = (opts.maxBodyMb ?? Number(process.env.MAX_BODY_MB || 30)) * 1024 * 1024;
  const cors = opts.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';
  const ratePerMin = opts.ratePerMin ?? Number(process.env.RATE_PER_MIN || 120);
  const buckets = new Map();

  function limited(ip) {
    const t = Date.now();
    const b = buckets.get(ip) || { n: 0, reset: t + 60000 };
    if (t > b.reset) { b.n = 0; b.reset = t + 60000; }
    b.n++;
    buckets.set(ip, b);
    if (buckets.size > 10000) for (const [k, v] of buckets) if (t > v.reset) buckets.delete(k);
    return b.n > ratePerMin;
  }

  function body(req) {
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0;
      req.on('data', c => { size += c.length; if (size > maxBody) { reject(new HttpError(413, 'too-large', 'The request is larger than ' + Math.round(maxBody / 1048576) + ' MB.')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  async function json(req) {
    const text = await body(req);
    try { return JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'bad-json', 'The request body is not valid JSON.'); }
  }
  function auth(req, role) {
    const h = req.headers.authorization || '';
    const tok = store.authenticate(h.startsWith('Bearer ') ? h.slice(7).trim() : '');
    if (!tok) throw new HttpError(401, 'unauthorised', 'A valid token is needed.');
    if (role === 'admin' && tok.role !== 'admin') throw new HttpError(403, 'forbidden', 'This needs an admin token.');
    return tok;
  }

  const routes = {
    'GET /health': () => ({ ok: true, engine: E.ENGINE_VERSION, rules: E.RULES_VERSION }),
    'GET /api/rules': () => ({ version: E.RULES_VERSION, rules: E.RULES }),

    'POST /api/verify': async (req) => {
      const doc = await json(req);
      const v = await E.verifyPassport(doc, { directory: doc && doc.directory });
      const { doc: _d, plot, ...rest } = v;
      return { ...rest, plot: plot ? { id: plot.id, name: plot.name, areaHa: plot.areaHa, commodity: plot.commodity, country: plot.producer.country, centroid: plot.centroid } : null, messages: v.problems.map(p => E.describe(p, 'en')) };
    },

    'POST /api/check': async (req, url) => {
      const text = await body(req);
      const lang = url.searchParams.get('lang') === 'fr' ? 'fr' : 'en';
      let parsed;
      try { parsed = E.parseAny(text, url.searchParams.get('filename') || ''); } catch (e) { throw new HttpError(422, 'unreadable', e.message); }
      const per = parsed.plots.map(p => E.checkPlot(p, { multiProducer: true, splitHolesOnExport: true }).map(i => ({ ...i, message: E.describe(i, lang) })));
      const batch = E.checkBatch(parsed.plots).map(i => ({ ...i, message: E.describe(i, lang) }));
      const report = E.fileReport(parsed.plots);
      return { format: parsed.format, rulesVersion: E.RULES_VERSION, plots: parsed.plots.map((p, i) => ({ name: p.name, issues: per[i] })), batch, file: { bytes: report.bytes, producers: report.producers, issues: report.issues.map(i => ({ ...i, message: E.describe(i, lang) })) } };
    },

    'GET /api/sync/state': (req) => {
      const t = auth(req);
      const s = store.stats(t.org);
      const p = store.people(t.org);
      return { org: t.org, name: store.org(t.org).name, role: t.role, plots: s.plots || 0, conflicts: s.conflicts || 0, cursor: s.cursor || 0, peopleVersion: p ? p.version : 0 };
    },

    'POST /api/sync/push': async (req) => {
      const t = auth(req);
      const input = await json(req);
      const plots = Array.isArray(input.plots) ? input.plots : [];
      if (plots.length > 5000) throw new HttpError(413, 'too-many', 'Send at most 5,000 plots at a time.');
      const result = { added: [], updated: [], unchanged: [], conflicts: [], rejected: [] };
      store.tx(() => {
        for (const p of plots) {
          const rows = store.plotsById(t.org, p && p.id);
          const reg = { format: E.REGISTER_FORMAT, version: 2, people: {}, plots: rows.map(r => ({ id: r.id, events: JSON.parse(r.events), ...(r.conflict_of ? { conflictOf: r.conflict_of, localId: r.local_id } : {}) })) };
          const before = new Map(reg.plots.map(x => [x.localId || x.id, x.events[x.events.length - 1].hash]));
          const r = E.mergeInto(reg, { format: E.REGISTER_FORMAT, plots: [{ id: p && p.id, events: p && p.events }] });
          for (const k of Object.keys(result)) result[k].push(...r[k]);
          for (const x of reg.plots) {
            const key = x.localId || x.id;
            if (before.get(key) !== x.events[x.events.length - 1].hash) store.savePlot(t.org, x);
          }
        }
      });
      return { ...result, cursor: store.stats(t.org).cursor || 0 };
    },

    'GET /api/sync/pull': (req, url) => {
      const t = auth(req);
      const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
      const limit = Math.min(2000, Math.max(1, Number(url.searchParams.get('limit')) || 500));
      const rows = store.pull(t.org, since, limit);
      return {
        plots: rows.map(r => ({ id: r.id, events: JSON.parse(r.events), ...(r.conflict_of ? { conflictOf: r.conflict_of, localId: r.local_id } : {}) })),
        cursor: rows.length ? rows[rows.length - 1].seq : since,
        more: rows.length === limit
      };
    },

    'POST /api/sync/resolve': async (req) => {
      const t = auth(req, 'admin');
      const { localId } = await json(req);
      const ok = store.tx(() => store.deletePlot(t.org, String(localId || '')));
      if (!ok) throw new HttpError(404, 'not-found', 'No such conflict copy.');
      return { ok: true };
    },

    'GET /api/sync/people': (req) => {
      const t = auth(req);
      const p = store.people(t.org);
      return p ? { box: JSON.parse(p.box), version: p.version, updated: p.updated } : { box: null, version: 0 };
    },

    'PUT /api/sync/people': async (req) => {
      const t = auth(req);
      const { box, version } = await json(req);
      if (!box || typeof box.iv !== 'string' || typeof box.ct !== 'string' || typeof box.salt !== 'string' || JSON.stringify(box).length > maxBody) throw new HttpError(400, 'bad-box', 'Send the encrypted people book as { salt, iv, ct }.');
      const r = store.putPeople(t.org, { alg: 'A256GCM', salt: box.salt, iv: box.iv, ct: box.ct }, version);
      if (!r.ok) throw new HttpError(409, 'version', 'The people book changed on the server. Pull, merge and try again.');
      return r;
    },

    'GET /api/org/tokens': (req) => ({ tokens: store.tokens(auth(req, 'admin').org) }),
    'POST /api/org/tokens': async (req) => {
      const t = auth(req, 'admin');
      const { label, role } = await json(req);
      return store.createToken(t.org, label, role);
    },
    'POST /api/org/tokens/revoke': async (req) => {
      const t = auth(req, 'admin');
      const { id } = await json(req);
      if (!store.revokeToken(t.org, String(id || ''))) throw new HttpError(404, 'not-found', 'No such active token.');
      return { ok: true };
    }
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, data) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
        'access-control-allow-origin': cors, 'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PUT, OPTIONS', 'x-content-type-options': 'nosniff'
      });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'OPTIONS') return send(204, {});
    const route = routes[req.method + ' ' + url.pathname];
    try {
      if (!route) throw new HttpError(404, 'not-found', 'No such endpoint.');
      const ip = req.socket.remoteAddress || '';
      if (!req.headers.authorization && url.pathname !== '/health' && limited(ip)) throw new HttpError(429, 'rate', 'Too many requests. Wait a minute.');
      send(200, await route(req, url));
    } catch (e) {
      if (e instanceof HttpError) send(e.status, { error: e.code, message: e.message });
      else { console.error(e); send(500, { error: 'internal', message: 'Something went wrong on the server.' }); }
    }
  });
  server.store = store;
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  createServer().listen(port, host, () => console.log(`Plot Passport server on http://${host}:${port} (engine ${E.ENGINE_VERSION})`));
}
