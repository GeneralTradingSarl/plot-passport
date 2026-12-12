/* Plot Passport records.
 * Each plot keeps its own tamper-evident history: every event carries the
 * SHA-256 hash of the one before it, so changing any past entry breaks the
 * chain. A passport is that history plus an optional ECDSA P-256 signature
 * by whoever issued it (a farmer, a cooperative, a field officer).
 * Pure JavaScript; signatures use the standard WebCrypto API.
 */
(function (root) {
  'use strict';

  const Geo = (typeof module !== 'undefined' && module.exports) ? require('./geo.js') : root.PlotGeo;

  /* ------------------------------------------------------------------ */
  /* SHA-256 in plain JavaScript (synchronous, works without https)     */
  /* ------------------------------------------------------------------ */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }

  function sha256(message) {
    const bytes = typeof message === 'string' ? utf8(message) : message;
    const len = bytes.length;
    const withPad = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(withPad);
    buf.set(bytes);
    buf[len] = 0x80;
    const bitLen = len * 8;
    const dv = new DataView(buf.buffer);
    dv.setUint32(withPad - 4, bitLen >>> 0);
    dv.setUint32(withPad - 8, Math.floor(bitLen / 0x100000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    for (let off = 0; off < withPad; off += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(off + t * 4);
      for (let t = 16; t < 64; t++) {
        const x = W[t - 15], y = W[t - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let t = 0; t < 64; t++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    let hex = '';
    for (let i = 0; i < 8; i++) hex += (H[i] >>> 0).toString(16).padStart(8, '0');
    return hex;
  }

  /* ------------------------------------------------------------------ */
  /* Encoding helpers                                                   */
  /* ------------------------------------------------------------------ */

  const GENESIS = '0'.repeat(64);
  const FORMAT = 'plot-passport';
  const REGISTER_FORMAT = 'plot-passport-register';
  const VERSION = 1;
  const SIG_ALG = 'ECDSA-P256-SHA256';
  const EVENT_TYPES = ['plot.create', 'plot.geometry', 'plot.update', 'plot.neighbour', 'plot.witness', 'plot.consent', 'plot.note'];
  const METHODS = ['walk', 'corners', 'point', 'import', 'manual', 'repair'];
  const SIDES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west', ''];

  /** Canonical JSON: sorted keys, so the same data always gives the same hash. */
  function canonical(v) {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Invalid number');
      return JSON.stringify(v === undefined ? null : v);
    }
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }

  function hashEvent(ev) {
    return sha256(canonical({ plot: ev.plot, seq: ev.seq, ts: ev.ts, type: ev.type, by: ev.by, data: ev.data, prev: ev.prev }));
  }

  /** Short readable code: 4 groups of 4 hex characters. */
  function fingerprint(hash) {
    const h = String(hash || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 16);
    return (h.match(/.{1,4}/g) || []).join('-');
  }

  function cryptoObj() {
    return (typeof globalThis !== 'undefined' && globalThis.crypto) || root.crypto || null;
  }

  function randomCode(len) {
    const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    const c = cryptoObj();
    const arr = new Uint8Array(len);
    if (c && c.getRandomValues) c.getRandomValues(arr);
    else for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    let out = '';
    for (let i = 0; i < len; i++) out += alphabet[arr[i] % alphabet.length];
    return out;
  }

  /** Plot identifier, for example PP-CI-7KQ4-M2XD. */
  function newPlotId(country) {
    const cc = /^[A-Z]{2}$/.test(String(country || '').toUpperCase()) ? String(country).toUpperCase() : 'XX';
    const r = randomCode(8);
    return 'PP-' + cc + '-' + r.slice(0, 4) + '-' + r.slice(4);
  }

  function b64urlFromBytes(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function bytesFromB64url(s) {
    const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4);
    if (typeof atob !== 'undefined') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const str = (x, max) => String(x == null ? '' : x).trim().slice(0, max || 200);

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function cleanPerson(p) {
    p = p || {};
    return { name: str(p.name, 120), country: str(p.country, 10).toUpperCase() };
  }

  /** Validates and normalises the data of one event. Throws a readable error. */
  function prepare(type, data, plot) {
    data = data || {};
    switch (type) {
      case 'plot.create': {
        const name = str(data.name, 120);
        if (!name) throw new Error('Give the plot a name, for example the farmer and the place.');
        const producer = cleanPerson(data.producer);
        if (producer.country && !/^[A-Z]{2}$/.test(producer.country)) throw new Error('The country must be a two-letter code such as CI, GH or BR.');
        const out = { name, producer, commodity: str(data.commodity, 40).toLowerCase(), place: str(data.place, 160) };
        if (data.declaredArea !== undefined && data.declaredArea !== '' && data.declaredArea !== null) out.declaredArea = areaNumber(data.declaredArea);
        return out;
      }
      case 'plot.geometry': {
        const g = data.geometry;
        if (!g || !g.type) throw new Error('A location is needed.');
        const method = METHODS.includes(data.method) ? data.method : 'manual';
        const out = { geometry: clone(g), method };
        if (Array.isArray(data.fixes)) {
          out.fixes = data.fixes.slice(0, 5000).map(f => ({
            lat: Geo.round6(Number(f.lat)), lon: Geo.round6(Number(f.lon)),
            acc: f.acc != null && Number.isFinite(Number(f.acc)) ? Math.round(Number(f.acc) * 10) / 10 : undefined,
            t: f.t != null ? Number(f.t) : undefined, n: f.n != null ? Number(f.n) : undefined
          })).filter(f => Number.isFinite(f.lat) && Number.isFinite(f.lon));
        }
        if (Array.isArray(data.changes)) out.changes = data.changes.map(c => str(c, 200));
        if (data.source) out.source = str(data.source, 200);
        if (data.declaredArea !== undefined && data.declaredArea !== '' && data.declaredArea !== null) out.declaredArea = areaNumber(data.declaredArea);
        return out;
      }
      case 'plot.update': {
        const out = {};
        if (data.name !== undefined) { out.name = str(data.name, 120); if (!out.name) throw new Error('The name cannot be empty.'); }
        if (data.producer !== undefined) {
          out.producer = cleanPerson(data.producer);
          if (out.producer.country && !/^[A-Z]{2}$/.test(out.producer.country)) throw new Error('The country must be a two-letter code such as CI, GH or BR.');
        }
        if (data.commodity !== undefined) out.commodity = str(data.commodity, 40).toLowerCase();
        if (data.place !== undefined) out.place = str(data.place, 160);
        if (data.declaredArea !== undefined) out.declaredArea = data.declaredArea === '' || data.declaredArea === null ? null : areaNumber(data.declaredArea);
        if (!Object.keys(out).length) throw new Error('Nothing to change.');
        return out;
      }
      case 'plot.neighbour': {
        const name = str(data.name, 120);
        if (!name) throw new Error('Give the neighbour’s name.');
        const status = data.status === 'disputed' ? 'disputed' : 'agreed';
        return { name, side: SIDES.includes(data.side) ? data.side : '', status, note: str(data.note, 400), contact: str(data.contact, 80) };
      }
      case 'plot.witness': {
        const name = str(data.name, 120);
        if (!name) throw new Error('Give the witness’s name.');
        return { name, role: str(data.role, 80), statement: str(data.statement, 400) };
      }
      case 'plot.consent': {
        const sharedWith = str(data.sharedWith, 120);
        if (!sharedWith) throw new Error('Say who the plot record is shared with.');
        return { sharedWith, purpose: str(data.purpose, 200), granted: data.granted !== false, until: str(data.until, 10) };
      }
      case 'plot.note': {
        const text = str(data.text, 1000);
        if (!text) throw new Error('The note is empty.');
        return { text };
      }
      default:
        throw new Error('Unknown event type: ' + type);
    }
  }

  function areaNumber(v) {
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) throw new Error('The area must be a number of hectares.');
    return Math.round(n * 10000) / 10000;
  }

  /**
   * Adds an event to a plot's history and returns it.
   * opts: { ts, by } where by is the name of the person recording it.
   */
  function record(plot, type, data, opts) {
    opts = opts || {};
    if (!plot || !Array.isArray(plot.events)) throw new Error('Not a plot record.');
    if (type === 'plot.create' && plot.events.length) throw new Error('This plot already exists.');
    if (type !== 'plot.create' && !plot.events.length) throw new Error('Create the plot first.');
    const clean = prepare(type, data, plot);
    const prev = plot.events.length ? plot.events[plot.events.length - 1].hash : GENESIS;
    const ev = { plot: plot.id, seq: plot.events.length + 1, ts: opts.ts != null ? opts.ts : Date.now(), type, by: str(opts.by, 120), data: clean, prev };
    ev.hash = hashEvent(ev);
    plot.events.push(ev);
    return ev;
  }

  /** Starts a new plot record. */
  function createPlot(data, opts) {
    opts = opts || {};
    const country = data && data.producer && data.producer.country;
    const plot = { id: opts.id || newPlotId(country), events: [] };
    record(plot, 'plot.create', data, opts);
    if (data && data.geometry) record(plot, 'plot.geometry', { geometry: data.geometry, method: data.method || 'manual', fixes: data.fixes, source: data.source, declaredArea: data.declaredArea }, opts);
    return plot;
  }

  /** Checks the hash chain. Returns { ok, count, brokenAt, reason, head }. */
  function verifyChain(plot) {
    const events = plot && plot.events;
    if (!Array.isArray(events) || !events.length) return { ok: false, count: 0, brokenAt: null, reason: 'empty', head: null };
    let prev = GENESIS;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || ev.seq !== i + 1) return { ok: false, count: events.length, brokenAt: i + 1, reason: 'sequence' };
      if (ev.plot !== plot.id) return { ok: false, count: events.length, brokenAt: ev.seq, reason: 'plot-id' };
      if (ev.prev !== prev) return { ok: false, count: events.length, brokenAt: ev.seq, reason: 'link' };
      if (!EVENT_TYPES.includes(ev.type)) return { ok: false, count: events.length, brokenAt: ev.seq, reason: 'type' };
      if (i === 0 && ev.type !== 'plot.create') return { ok: false, count: events.length, brokenAt: 1, reason: 'type' };
      if (hashEvent(ev) !== ev.hash) return { ok: false, count: events.length, brokenAt: ev.seq, reason: 'content' };
      prev = ev.hash;
    }
    return { ok: true, count: events.length, brokenAt: null, reason: null, head: prev };
  }

  const REASONS = {
    empty: 'The record has no history.',
    sequence: 'An entry is missing or out of order.',
    'plot-id': 'An entry belongs to another plot.',
    link: 'An entry does not follow the one before it: something was removed or inserted.',
    type: 'An entry has an unknown type.',
    content: 'An entry was changed after it was recorded.'
  };

  /** Current state of a plot, worked out from its history. */
  function derivePlot(plot) {
    const st = {
      id: plot.id, name: '', producer: { name: '', country: '' }, commodity: '', place: '', declaredArea: undefined,
      geometry: null, method: '', fixes: [], geometryVersions: 0, geometryChanges: [],
      neighbours: [], witnesses: [], consents: [], notes: [],
      createdAt: null, updatedAt: null, head: null, count: plot.events.length, recorders: []
    };
    const recorders = new Set();
    for (const ev of plot.events) {
      const d = ev.data || {};
      if (ev.by) recorders.add(ev.by);
      if (st.createdAt === null) st.createdAt = ev.ts;
      st.updatedAt = ev.ts;
      st.head = ev.hash;
      switch (ev.type) {
        case 'plot.create':
          st.name = d.name; st.producer = clone(d.producer || st.producer); st.commodity = d.commodity || ''; st.place = d.place || '';
          if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea;
          break;
        case 'plot.geometry':
          st.geometry = d.geometry; st.method = d.method; st.fixes = d.fixes || []; st.geometryVersions++;
          st.geometryChanges.push({ seq: ev.seq, ts: ev.ts, method: d.method, changes: d.changes || [], by: ev.by });
          if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea;
          break;
        case 'plot.update':
          ['name', 'commodity', 'place'].forEach(k => { if (d[k] !== undefined) st[k] = d[k]; });
          if (d.producer) st.producer = clone(d.producer);
          if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea === null ? undefined : d.declaredArea;
          break;
        case 'plot.neighbour': {
          // The latest statement by the same neighbour replaces earlier ones.
          const key = d.name.toLowerCase();
          st.neighbours = st.neighbours.filter(n => n.name.toLowerCase() !== key);
          st.neighbours.push(Object.assign({ seq: ev.seq, ts: ev.ts, by: ev.by }, d));
          break;
        }
        case 'plot.witness': st.witnesses.push(Object.assign({ seq: ev.seq, ts: ev.ts, by: ev.by }, d)); break;
        case 'plot.consent': {
          const key = d.sharedWith.toLowerCase();
          st.consents = st.consents.filter(c => c.sharedWith.toLowerCase() !== key);
          st.consents.push(Object.assign({ seq: ev.seq, ts: ev.ts, by: ev.by }, d));
          break;
        }
        case 'plot.note': st.notes.push({ seq: ev.seq, ts: ev.ts, by: ev.by, text: d.text }); break;
      }
    }
    st.recorders = Array.from(recorders);
    st.areaHa = st.geometry ? Geo.areaHa(st.geometry) : 0;
    st.centroid = st.geometry ? Geo.centroid(st.geometry) : null;
    st.accuracies = st.fixes.map(f => f.acc).filter(a => Number.isFinite(a));
    return st;
  }

  /** Plot in the shape the geometry checks and the EUDR export expect. */
  function asGeoPlot(st) {
    return {
      name: st.name, producer: st.producer, commodity: st.commodity, declaredArea: st.declaredArea, geometry: st.geometry,
      evidence: st.accuracies && st.accuracies.length ? { accuracies: st.accuracies } : undefined
    };
  }

  /** Issues for one plot: geometry and EUDR details, plus how well the boundary is backed. */
  function checkRecord(st, opts) {
    const issues = st.geometry ? Geo.checkPlot(asGeoPlot(st), opts) : [{ level: 'error', code: 'no-geometry', message: 'The plot has no location yet. Walk the boundary, add the corners or import a file.' }];
    const disputed = st.neighbours.filter(n => n.status === 'disputed');
    if (disputed.length) issues.push({ level: 'warning', code: 'boundary-disputed', message: disputed.length + ' neighbour(s) dispute the boundary: ' + disputed.map(n => n.name).join(', ') + '.' });
    return issues;
  }

  /** How strong the evidence behind a plot is, as a short list a person can read. */
  function evidenceSummary(st) {
    const agreed = st.neighbours.filter(n => n.status === 'agreed').length;
    const disputed = st.neighbours.filter(n => n.status === 'disputed').length;
    const measured = st.method === 'walk' || st.method === 'corners';
    const accOk = st.accuracies.length && Math.max.apply(null, st.accuracies) <= 10;
    const items = [
      { ok: !!st.geometry, label: st.geometry ? (st.geometry.type === 'Point' ? 'Location recorded as a point' : 'Boundary recorded as a polygon') : 'No location yet' },
      { ok: measured, label: measured ? 'Measured on the ground (' + (st.method === 'walk' ? 'boundary walked' : 'corners visited') + ')' : 'Not measured on the ground by this app' },
      { ok: !!accOk, label: st.accuracies.length ? 'GPS accuracy ' + Math.round(Math.min.apply(null, st.accuracies)) + ' to ' + Math.round(Math.max.apply(null, st.accuracies)) + ' m' : 'No GPS accuracy recorded' },
      { ok: agreed > 0 && !disputed, label: agreed + ' neighbour(s) agree' + (disputed ? ', ' + disputed + ' dispute' : '') },
      { ok: st.witnesses.length > 0, label: st.witnesses.length + ' witness(es)' },
      { ok: st.consents.some(c => c.granted), label: st.consents.filter(c => c.granted).length + ' sharing consent(s) recorded' }
    ];
    return { items, score: items.filter(i => i.ok).length, of: items.length };
  }

  /* ------------------------------------------------------------------ */
  /* Keys and signatures (WebCrypto)                                    */
  /* ------------------------------------------------------------------ */

  function subtle() {
    const c = cryptoObj();
    return c && c.subtle ? c.subtle : null;
  }

  function publicJwk(jwk) { return { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }; }

  function keyFingerprint(jwk) { return fingerprint(sha256(canonical(publicJwk(jwk)))); }

  /** New signing identity: { name, organisation, privateJwk, publicJwk, keyId, createdAt }. */
  async function generateIdentity(name, organisation) {
    const s = subtle();
    if (!s) throw new Error('This browser cannot create signing keys. Open the app over https or in a recent browser.');
    const pair = await s.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const priv = await s.exportKey('jwk', pair.privateKey);
    const pub = publicJwk(await s.exportKey('jwk', pair.publicKey));
    return { name: str(name, 120), organisation: str(organisation, 120), privateJwk: priv, publicJwk: pub, keyId: keyFingerprint(pub), createdAt: Date.now() };
  }

  function signedPart(doc) {
    return canonical({ format: doc.format, version: doc.version, plot: doc.plot, head: doc.head, count: doc.events ? doc.events.length : 0, issuedAt: doc.issuedAt, issuer: doc.issuer });
  }

  /* ------------------------------------------------------------------ */
  /* Passports                                                          */
  /* ------------------------------------------------------------------ */

  function summaryOf(st) {
    return {
      id: st.id, name: st.name, producer: st.producer, commodity: st.commodity, place: st.place,
      areaHa: Math.round(st.areaHa * 10000) / 10000, declaredArea: st.declaredArea,
      centroid: st.centroid, geometryType: st.geometry ? st.geometry.type : null,
      neighboursAgreed: st.neighbours.filter(n => n.status === 'agreed').map(n => n.name),
      neighboursDisputed: st.neighbours.filter(n => n.status === 'disputed').map(n => n.name),
      witnesses: st.witnesses.map(w => w.name)
    };
  }

  /**
   * Builds a passport file for one plot. With an identity, it is signed.
   * The signature covers the head of the hash chain, so it vouches for the whole history.
   */
  async function issuePassport(plot, identity, opts) {
    opts = opts || {};
    const chain = verifyChain(plot);
    if (!chain.ok) throw new Error('This plot record is damaged and cannot be issued: ' + REASONS[chain.reason]);
    const st = derivePlot(plot);
    const doc = {
      format: FORMAT, version: VERSION,
      plot: summaryOf(st),
      events: clone(plot.events),
      head: chain.head,
      issuedAt: opts.issuedAt || new Date().toISOString(),
      issuer: identity ? { name: identity.name, organisation: identity.organisation || '' } : null,
      notice: 'This is a record of a farm plot and of who confirmed its boundary. It is not a land title.'
    };
    if (identity) {
      const s = subtle();
      if (!s) throw new Error('This browser cannot sign. Export without a signature, or use a recent browser.');
      const key = await s.importKey('jwk', identity.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      const sig = await s.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(signedPart(doc)));
      doc.signature = { alg: SIG_ALG, publicKey: publicJwk(identity.publicJwk), keyId: keyFingerprint(identity.publicJwk), value: b64urlFromBytes(new Uint8Array(sig)) };
    }
    return doc;
  }

  /**
   * Checks a passport file anyone sent you. Works offline.
   * Returns { ok, format, chain, signature: 'valid'|'invalid'|'absent'|'unsupported', keyId, issuer, plot, issues, problems }.
   */
  async function verifyPassport(input) {
    let doc = input;
    const problems = [];
    if (typeof input === 'string') {
      try { doc = JSON.parse(input); } catch (e) { return { ok: false, problems: ['This is not a passport file (it is not valid JSON).'] }; }
    }
    if (!doc || doc.format !== FORMAT) return { ok: false, problems: ['This is not a Plot Passport file.'] };
    if (doc.version !== VERSION) problems.push('This passport uses format version ' + doc.version + '; this app reads version ' + VERSION + '.');
    const plotId = doc.plot && doc.plot.id;
    const plot = { id: plotId, events: Array.isArray(doc.events) ? doc.events : [] };
    const chain = verifyChain(plot);
    if (!chain.ok) problems.push('The history does not hold together at entry ' + (chain.brokenAt || '?') + '. ' + (REASONS[chain.reason] || ''));
    else if (chain.head !== doc.head) problems.push('The history does not end where the passport says it does.');
    let st = null;
    if (chain.ok) {
      st = derivePlot(plot);
      const expected = canonical(summaryOf(st));
      if (expected !== canonical(doc.plot)) problems.push('The summary at the top of the file does not match the history: it was changed after the passport was issued.');
    }
    let signature = 'absent', keyId = null;
    if (doc.signature) {
      const sg = doc.signature;
      keyId = sg.publicKey ? keyFingerprint(sg.publicKey) : null;
      const s = subtle();
      if (sg.alg !== SIG_ALG || !sg.publicKey || !sg.value) signature = 'invalid';
      else if (!s) signature = 'unsupported';
      else {
        try {
          const key = await s.importKey('jwk', publicJwk(sg.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
          const good = await s.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytesFromB64url(sg.value), utf8(signedPart(doc)));
          signature = good ? 'valid' : 'invalid';
        } catch (e) { signature = 'invalid'; }
      }
      if (sg.keyId && keyId && sg.keyId !== keyId) problems.push('The key code written in the file does not match its key.');
      if (signature === 'invalid') problems.push('The signature does not match. The file was changed after it was signed, or the signature is fake.');
    }
    const issues = st ? checkRecord(st) : [];
    const ok = chain.ok && chain.head === doc.head && signature !== 'invalid' && !problems.some(p => /does not/.test(p));
    return { ok, format: FORMAT, chain, signature, keyId, issuer: doc.issuer || null, issuedAt: doc.issuedAt, plot: st, issues, problems, doc };
  }

  /* ------------------------------------------------------------------ */
  /* Registers: many plots kept together, merged without a server       */
  /* ------------------------------------------------------------------ */

  function emptyRegister() { return { format: REGISTER_FORMAT, version: VERSION, plots: [] }; }

  function exportRegister(reg) {
    return { format: REGISTER_FORMAT, version: VERSION, exportedAt: new Date().toISOString(), plots: reg.plots.map(p => ({ id: p.id, events: p.events })) };
  }

  /**
   * Merges plots from another register or passport into this one.
   * A plot whose history extends ours replaces it; one that ours already contains is ignored;
   * one that went a different way is kept beside ours as a conflict copy.
   * Returns { added, updated, unchanged, conflicts, rejected }.
   */
  function mergeInto(reg, incoming) {
    const result = { added: [], updated: [], unchanged: [], conflicts: [], rejected: [] };
    let list = [];
    if (incoming && incoming.format === FORMAT) list = [{ id: incoming.plot && incoming.plot.id, events: incoming.events }];
    else if (incoming && incoming.format === REGISTER_FORMAT) list = incoming.plots || [];
    else throw new Error('This is neither a Plot Passport nor a register backup.');
    for (const p of list) {
      const copy = { id: p.id, events: clone(p.events || []) };
      const chain = verifyChain(copy);
      if (!chain.ok) { result.rejected.push({ id: p.id, reason: REASONS[chain.reason] || chain.reason }); continue; }
      const idx = reg.plots.findIndex(x => x.id === copy.id);
      if (idx < 0) { reg.plots.push(copy); result.added.push(copy.id); continue; }
      const ours = reg.plots[idx];
      const n = Math.min(ours.events.length, copy.events.length);
      let same = 0;
      while (same < n && ours.events[same].hash === copy.events[same].hash) same++;
      if (same === copy.events.length) result.unchanged.push(copy.id);
      else if (same === ours.events.length) { reg.plots[idx] = copy; result.updated.push(copy.id); }
      else {
        // Keep theirs as a separate record so nothing is lost; a person decides.
        const conflictId = copy.id + '-COPY-' + randomCode(4);
        if (!reg.plots.some(x => x.events.length && x.events[x.events.length - 1].hash === copy.events[copy.events.length - 1].hash)) {
          reg.plots.push({ id: copy.id, events: copy.events, conflictOf: copy.id, localId: conflictId });
          result.conflicts.push({ id: copy.id, divergedAt: same + 1 });
        } else result.unchanged.push(copy.id);
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Exports                                                            */
  /* ------------------------------------------------------------------ */

  function eudrFor(plots, opts) {
    const geoPlots = plots.map(p => asGeoPlot(derivePlot(p))).filter(p => p.geometry);
    return Geo.toEudrGeoJSON(geoPlots, opts);
  }

  function csvEscape(v) {
    const s = v == null ? '' : String(v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** One row per plot, for spreadsheets. */
  function registerCSV(plots) {
    const head = ['plot_id', 'name', 'producer', 'country', 'commodity', 'place', 'geometry', 'area_ha', 'declared_area_ha', 'centroid_lat', 'centroid_lon', 'method', 'neighbours_agreed', 'neighbours_disputed', 'witnesses', 'errors', 'warnings', 'history_code'];
    const rows = plots.map(p => {
      const st = derivePlot(p);
      const issues = checkRecord(st);
      return [st.id, st.name, st.producer.name, st.producer.country, st.commodity, st.place, st.geometry ? st.geometry.type : '',
        st.geometry && st.geometry.type !== 'Point' ? st.areaHa.toFixed(4) : '', st.declaredArea != null ? st.declaredArea : '',
        st.centroid ? st.centroid[1] : '', st.centroid ? st.centroid[0] : '', st.method,
        st.neighbours.filter(n => n.status === 'agreed').length, st.neighbours.filter(n => n.status === 'disputed').length, st.witnesses.length,
        issues.filter(i => i.level === 'error').length, issues.filter(i => i.level === 'warning').length, fingerprint(st.head)];
    });
    return [head].concat(rows).map(r => r.map(csvEscape).join(',')).join('\n') + '\n';
  }

  /** Average of GPS fixes taken at one corner, weighted by accuracy. */
  function averageFixes(fixes) {
    const good = fixes.filter(f => Number.isFinite(f.lat) && Number.isFinite(f.lon));
    if (!good.length) return null;
    let w = 0, lat = 0, lon = 0;
    for (const f of good) {
      const acc = Number.isFinite(f.acc) && f.acc > 0 ? f.acc : 20;
      const wi = 1 / (acc * acc);
      w += wi; lat += f.lat * wi; lon += f.lon * wi;
    }
    const best = Math.min.apply(null, good.map(f => Number.isFinite(f.acc) ? f.acc : Infinity));
    // Averaging n independent fixes narrows the error, but GPS errors are correlated over short times.
    const acc = Number.isFinite(best) ? Math.max(1, best / Math.sqrt(Math.min(good.length, 4))) : undefined;
    return { lat: Geo.round6(lat / w), lon: Geo.round6(lon / w), acc: acc !== undefined ? Math.round(acc * 10) / 10 : undefined, n: good.length, t: good[good.length - 1].t };
  }

  /** Thins a walked track: drops fixes closer than minStep metres to the last kept one. */
  function thinTrack(fixes, minStep) {
    minStep = minStep || 3;
    const out = [];
    for (const f of fixes) {
      if (!out.length || Geo.distance([out[out.length - 1].lon, out[out.length - 1].lat], [f.lon, f.lat]) >= minStep) out.push(f);
    }
    return out;
  }

  /** Polygon from corner or track fixes (lat/lon objects). */
  function polygonFromFixes(fixes, simplifyMetres) {
    const ring = Geo.closeRing(fixes.map(f => [Geo.round6(f.lon), Geo.round6(f.lat)]));
    let r = Geo.dedupeRing(ring);
    if (simplifyMetres && Geo.openRing(r).length > 6) r = Geo.simplifyRing(r, simplifyMetres);
    return Geo.rewind({ type: 'Polygon', coordinates: [r] });
  }

  const api = {
    FORMAT, REGISTER_FORMAT, VERSION, SIG_ALG, GENESIS, EVENT_TYPES, METHODS, SIDES, REASONS,
    sha256, canonical, fingerprint, newPlotId, hashEvent, utf8,
    createPlot, record, verifyChain, derivePlot, asGeoPlot, checkRecord, evidenceSummary,
    generateIdentity, keyFingerprint, publicJwk, issuePassport, verifyPassport, summaryOf,
    emptyRegister, exportRegister, mergeInto, eudrFor, registerCSV,
    averageFixes, thinTrack, polygonFromFixes, b64urlFromBytes, bytesFromB64url
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlotPassport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

