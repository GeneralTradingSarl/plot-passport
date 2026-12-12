/* Plot Passport records, format v2.
 * Each plot keeps its own tamper-evident history: every event carries the
 * SHA-256 hash of the one before it, so changing any past entry breaks the chain.
 * People are referred to by salted hashes; their names live in a separate
 * "people book" of disclosures. Deleting a disclosure erases the person while
 * every hash and signature stays valid (crypto-shredding).
 * Format v1 files (names inside events) are still read and verified. */

import * as Geo from './geo.js';
import { sha256, canonical, fingerprint, randomCode, randomBytes, b64urlFromBytes, SIG_ALG, keyFingerprint, publicJwk, signText, verifyText } from './crypto.js';
import { lookupKey } from './directory.js';

export const FORMAT = 'plot-passport';
export const REGISTER_FORMAT = 'plot-passport-register';
export const VERSION = 2;
export const GENESIS = '0'.repeat(64);
export const V1_EVENT_TYPES = ['plot.create', 'plot.geometry', 'plot.update', 'plot.neighbour', 'plot.witness', 'plot.consent', 'plot.note'];
export const EVENT_TYPES = V1_EVENT_TYPES.concat(['plot.cosign', 'plot.risk', 'plot.filing', 'plot.dispute-resolve', 'plot.merge']);
export const METHODS = ['walk', 'corners', 'point', 'import', 'manual', 'repair', 'simulated'];
export const SIDES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west', ''];
export const PRODUCER_ROLES = ['owner-custom', 'owner-titled', 'tenant', 'sharecropper', 'user-permission', 'group', ''];
/** Domain separation for neighbours' co-signatures. */
export const COSIGN_CONTEXT = 'plot-passport/cosign/v1';
export const NOTICE = 'This is a record of a farm plot and of who confirmed its boundary. It is not a land title.';

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const str = (x, max = 200) => String(x == null ? '' : x).trim().slice(0, max);

/* ------------------------------------------------------------------ */
/* People: salted references and the people book                      */
/* ------------------------------------------------------------------ */

/** Reference of a disclosure { name, salt }: 'p_' and 32 hex characters (128 bits). */
export function personRef(disclosure) {
  return 'p_' + sha256(canonical({ name: disclosure.name, salt: disclosure.salt })).slice(0, 32);
}

export function isRef(x) { return typeof x === 'string' && /^p_[0-9a-f]{32}$/.test(x); }

/** Finds or adds a person in a people book { ref: { name, salt } } and returns the ref. */
export function ensurePerson(people, name) {
  const n = str(name, 120);
  if (!n) return '';
  if (!people) throw new Error('A people book is needed to record a person in format v2.');
  const key = n.toLowerCase();
  for (const ref of Object.keys(people)) if (people[ref] && String(people[ref].name).toLowerCase() === key) return ref;
  const disclosure = { name: n, salt: b64urlFromBytes(randomBytes(16)) };
  const ref = personRef(disclosure);
  people[ref] = disclosure;
  return ref;
}

/** Name for a ref, or '' when the person was erased or is unknown. */
export function nameOf(people, ref) {
  if (!ref) return '';
  if (!isRef(ref)) return String(ref); // format v1 stored names directly
  const d = people && people[ref];
  return d && personRef(d) === ref ? d.name : '';
}

/** Only the disclosures that match their ref, for the refs asked. */
export function disclosuresFor(people, refs) {
  const out = {};
  for (const ref of refs) {
    const d = people && people[ref];
    if (d && personRef(d) === ref) out[ref] = { name: d.name, salt: d.salt };
  }
  return out;
}

/** Erases a person: removes the disclosure. Histories and signatures stay valid. */
export function erasePerson(people, ref) {
  if (people && people[ref]) { delete people[ref]; return true; }
  return false;
}

/* ------------------------------------------------------------------ */
/* Plot identifiers and event hashing                                 */
/* ------------------------------------------------------------------ */

/** Plot identifier, for example PP-CI-7KQ4-M2XD. */
export function newPlotId(country) {
  const cc = /^[A-Z]{2}$/.test(String(country || '').toUpperCase()) ? String(country).toUpperCase() : 'XX';
  const r = randomCode(8);
  return 'PP-' + cc + '-' + r.slice(0, 4) + '-' + r.slice(4);
}

export function hashEvent(ev) {
  if (ev.v === 2) return sha256(canonical({ v: 2, plot: ev.plot, seq: ev.seq, ts: ev.ts, type: ev.type, by: ev.by, data: ev.data, prev: ev.prev }));
  return sha256(canonical({ plot: ev.plot, seq: ev.seq, ts: ev.ts, type: ev.type, by: ev.by, data: ev.data, prev: ev.prev }));
}

export function plotVersion(plot) {
  return plot && plot.events && plot.events.length && plot.events[0].v === 2 ? 2 : plot && plot.events && plot.events.length ? 1 : VERSION;
}

/* ------------------------------------------------------------------ */
/* Event data                                                         */
/* ------------------------------------------------------------------ */

function areaNumber(v) {
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) throw new Error('The area must be a number of hectares.');
  return Math.round(n * 10000) / 10000;
}

function cleanFixes(fixes) {
  return fixes.slice(0, 5000).map(f => {
    const o = { lat: Geo.round6(Number(f.lat)), lon: Geo.round6(Number(f.lon)) };
    if (f.acc != null && Number.isFinite(Number(f.acc))) o.acc = Math.round(Number(f.acc) * 10) / 10;
    if (f.t != null && Number.isFinite(Number(f.t))) o.t = Number(f.t);
    if (f.n != null && Number.isFinite(Number(f.n))) o.n = Number(f.n);
    return o;
  }).filter(f => Number.isFinite(f.lat) && Number.isFinite(f.lon));
}

function personField(input, people) {
  if (isRef(input)) return input;
  return ensurePerson(people, input);
}

function producerOf(p, people) {
  p = p || {};
  const country = str(p.country, 10).toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) throw new Error('The country must be a two-letter code such as CI, GH or BR.');
  const out = { ref: p.ref && isRef(p.ref) ? p.ref : personField(p.name, people), country };
  if (p.role && PRODUCER_ROLES.includes(p.role)) out.role = p.role;
  return out;
}

/** Validates and normalises the data of one v2 event. Throws a readable error. */
function prepare(type, data, people) {
  data = data || {};
  switch (type) {
    case 'plot.create': {
      const name = str(data.name, 120);
      if (!name) throw new Error('Give the plot a name, for example the place and the crop.');
      const out = { name, producer: producerOf(data.producer, people), commodity: str(data.commodity, 40).toLowerCase(), place: str(data.place, 160) };
      if (data.declaredArea !== undefined && data.declaredArea !== '' && data.declaredArea !== null) out.declaredArea = areaNumber(data.declaredArea);
      if (data.migratedFrom) out.migratedFrom = { version: 1, head: str(data.migratedFrom.head, 64), count: Number(data.migratedFrom.count) || 0 };
      return out;
    }
    case 'plot.geometry': {
      const g = data.geometry;
      if (!g || !g.type) throw new Error('A location is needed.');
      const out = { geometry: clone(g), method: METHODS.includes(data.method) ? data.method : 'manual' };
      if (Array.isArray(data.fixes) && data.fixes.length) {
        out.fixes = cleanFixes(data.fixes);
        const acc = out.fixes.map(f => f.acc).filter(Number.isFinite);
        if (acc.length) out.accuracy = { min: Math.min(...acc), max: Math.max(...acc) };
      }
      if (Array.isArray(data.changes) && data.changes.length) out.changes = data.changes.slice(0, 50).map(c => typeof c === 'string' ? { fix: 'note', params: { text: str(c, 200) } } : { fix: str(c.fix, 40), params: clone(c.params || {}) });
      if (data.source) out.source = str(data.source, 200);
      if (data.declaredArea !== undefined && data.declaredArea !== '' && data.declaredArea !== null) out.declaredArea = areaNumber(data.declaredArea);
      return out;
    }
    case 'plot.update': {
      const out = {};
      if (data.name !== undefined) { out.name = str(data.name, 120); if (!out.name) throw new Error('The name cannot be empty.'); }
      if (data.producer !== undefined) out.producer = producerOf(data.producer, people);
      if (data.commodity !== undefined) out.commodity = str(data.commodity, 40).toLowerCase();
      if (data.place !== undefined) out.place = str(data.place, 160);
      if (data.declaredArea !== undefined) out.declaredArea = data.declaredArea === '' || data.declaredArea === null ? null : areaNumber(data.declaredArea);
      if (!Object.keys(out).length) throw new Error('Nothing to change.');
      return out;
    }
    case 'plot.neighbour': {
      const side = SIDES.includes(data.side) ? data.side : '';
      const status = ['agreed', 'disputed', 'not-asked'].includes(data.status) ? data.status : 'agreed';
      if (data.natural) {
        const natural = str(data.natural, 160);
        return { natural, side, status: 'agreed', note: str(data.note, 400) };
      }
      const person = personField(data.person || data.name, people);
      if (!person) throw new Error('Give the neighbour’s name.');
      return { person, side, status, note: str(data.note, 400) };
    }
    case 'plot.witness': {
      const person = personField(data.person || data.name, people);
      if (!person) throw new Error('Give the witness’s name.');
      return { person, role: str(data.role, 80), statement: str(data.statement, 400) };
    }
    case 'plot.consent': {
      const grantee = str(data.grantee || data.sharedWith, 120);
      if (!grantee) throw new Error('Say who the plot record is shared with.');
      const until = str(data.until, 10);
      if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('The end date must look like 2027-12-31.');
      return { grantee, purpose: str(data.purpose, 200), granted: data.granted !== false, until };
    }
    case 'plot.note': {
      const text = str(data.text, 1000);
      if (!text) throw new Error('The note is empty.');
      return { text };
    }
    case 'plot.cosign': {
      const out = {
        event: str(data.event, 64), seq: Number(data.seq), keyId: str(data.keyId, 19), publicKey: publicJwk(data.publicKey || {}),
        signature: str(data.signature, 200), signedAt: str(data.signedAt, 30)
      };
      if (data.signer) out.signer = personField(data.signer, people);
      if (!/^[0-9a-f]{64}$/.test(out.event) || !Number.isInteger(out.seq) || !out.signature) throw new Error('This co-signature is incomplete.');
      return out;
    }
    case 'plot.risk': {
      const service = str(data.service, 80);
      if (!service) throw new Error('Name the service that gave this result.');
      const results = clone(data.results || {});
      if (canonical(results).length > 8000) throw new Error('The result is too large to store in the history.');
      return { service, version: str(data.version, 40), date: str(data.date, 30), results, responseHash: str(data.responseHash, 64) };
    }
    case 'plot.filing': {
      const reference = str(data.reference, 80);
      if (!reference) throw new Error('Give the statement reference number.');
      return { reference, verification: str(data.verification, 80), operator: str(data.operator, 160), date: str(data.date, 30), kind: data.kind === 'simplified' ? 'simplified' : 'dds' };
    }
    case 'plot.dispute-resolve': {
      const persons = (Array.isArray(data.persons) ? data.persons : []).map(p => personField(p, people)).filter(Boolean);
      const outcome = ['agreed', 'boundary-changed', 'unresolved'].includes(data.outcome) ? data.outcome : 'agreed';
      return { persons, outcome, decision: str(data.decision, 600), reference: str(data.reference, 120) };
    }
    case 'plot.merge': {
      return { kept: str(data.kept, 64), discarded: str(data.discarded, 64), decision: str(data.decision, 400) };
    }
    default:
      throw new Error('Unknown event type: ' + type);
  }
}

/**
 * Adds an event to a plot's history and returns it.
 * opts: { ts, by (a name or a person ref), people (the people book) }.
 */
export function record(plot, type, data, opts = {}) {
  if (!plot || !Array.isArray(plot.events)) throw new Error('Not a plot record.');
  if (type === 'plot.create' && plot.events.length) throw new Error('This plot already exists.');
  if (type !== 'plot.create' && !plot.events.length) throw new Error('Create the plot first.');
  if (plot.events.length && plotVersion(plot) !== 2) throw new Error('This plot uses format v1. Migrate it to v2 before adding to it.');
  const clean = prepare(type, data, opts.people);
  const prev = plot.events.length ? plot.events[plot.events.length - 1].hash : GENESIS;
  const by = opts.by ? (isRef(opts.by) ? opts.by : ensurePerson(opts.people, opts.by)) : '';
  const ev = { v: 2, plot: plot.id, seq: plot.events.length + 1, ts: opts.ts != null ? Number(opts.ts) : Date.now(), type, by, data: clean, prev };
  ev.hash = hashEvent(ev);
  plot.events.push(ev);
  return ev;
}

/** Starts a new plot record (and its first geometry, when given). */
export function createPlot(data, opts = {}) {
  const country = data && data.producer && data.producer.country;
  const plot = { id: opts.id || newPlotId(country), events: [] };
  record(plot, 'plot.create', data, opts);
  if (data && data.geometry) record(plot, 'plot.geometry', { geometry: data.geometry, method: data.method || 'manual', fixes: data.fixes, source: data.source, declaredArea: data.declaredArea }, opts);
  return plot;
}

/* ------------------------------------------------------------------ */
/* Verification of a history                                          */
/* ------------------------------------------------------------------ */

/** Checks the hash chain. Returns { ok, version, count, brokenAt, reason, head }. */
export function verifyChain(plot) {
  const events = plot && plot.events;
  if (!Array.isArray(events) || !events.length) return { ok: false, count: 0, brokenAt: null, reason: 'empty', head: null };
  const version = events[0] && events[0].v === 2 ? 2 : 1;
  const types = version === 2 ? EVENT_TYPES : V1_EVENT_TYPES;
  let prev = GENESIS;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const fail = (reason, at) => ({ ok: false, version, count: events.length, brokenAt: at, reason, head: null });
    if (!ev || typeof ev !== 'object') return fail('sequence', i + 1);
    if ((version === 2) !== (ev.v === 2)) return fail('version-mix', i + 1);
    if (ev.seq !== i + 1) return fail('sequence', i + 1);
    if (ev.plot !== plot.id) return fail('plot-id', ev.seq);
    if (ev.prev !== prev) return fail('link', ev.seq);
    if (!types.includes(ev.type)) return fail('type', ev.seq);
    if (i === 0 && ev.type !== 'plot.create') return fail('type', 1);
    if (i > 0 && ev.type === 'plot.create') return fail('type', ev.seq);
    if (hashEvent(ev) !== ev.hash) return fail('content', ev.seq);
    prev = ev.hash;
  }
  return { ok: true, version, count: events.length, brokenAt: null, reason: null, head: prev };
}

export const CHAIN_REASONS = ['empty', 'sequence', 'plot-id', 'link', 'type', 'content', 'version-mix'];

/* ------------------------------------------------------------------ */
/* Derived state                                                      */
/* ------------------------------------------------------------------ */

/**
 * Current state of a plot, worked out from its history.
 * With a people book, names are filled in; without, they are ''.
 */
export function derivePlot(plot, people) {
  const v1 = plotVersion(plot) === 1;
  const who = (refOrName) => (v1 ? String(refOrName || '') : nameOf(people, refOrName));
  const st = {
    id: plot.id, version: v1 ? 1 : 2, name: '', producer: { ref: '', name: '', country: '' }, commodity: '', place: '', declaredArea: undefined,
    geometry: null, method: '', fixes: [], geometryVersions: 0, geometryChanges: [], previousAreaHa: null,
    neighbours: [], witnesses: [], consents: [], notes: [], cosigns: [], risks: [], filings: [], resolutions: [], merges: [],
    createdAt: null, updatedAt: null, head: null, count: plot.events.length, recorders: [], migratedFrom: null
  };
  const recorders = new Set();
  for (const ev of plot.events) {
    const d = ev.data || {};
    if (ev.by) recorders.add(ev.by);
    if (st.createdAt === null) st.createdAt = ev.ts;
    st.updatedAt = ev.ts;
    st.head = ev.hash;
    const base = { seq: ev.seq, ts: ev.ts, by: ev.by, byName: who(ev.by) };
    switch (ev.type) {
      case 'plot.create':
        st.name = d.name; st.commodity = d.commodity || ''; st.place = d.place || '';
        st.producer = v1 ? { ref: '', name: (d.producer && d.producer.name) || '', country: (d.producer && d.producer.country) || '' }
          : { ref: (d.producer && d.producer.ref) || '', name: who(d.producer && d.producer.ref), country: (d.producer && d.producer.country) || '', role: d.producer && d.producer.role };
        if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea;
        if (d.migratedFrom) st.migratedFrom = d.migratedFrom;
        break;
      case 'plot.geometry':
        if (st.geometry) st.previousAreaHa = Geo.areaHa(st.geometry);
        st.geometry = d.geometry; st.method = d.method; st.fixes = d.fixes || []; st.geometryVersions++;
        st.geometryChanges.push({ ...base, method: d.method, changes: d.changes || [], source: d.source || '' });
        if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea;
        break;
      case 'plot.update':
        ['name', 'commodity', 'place'].forEach(k => { if (d[k] !== undefined) st[k] = d[k]; });
        if (d.producer) st.producer = v1 ? { ref: '', name: d.producer.name || '', country: d.producer.country || '' } : { ref: d.producer.ref || '', name: who(d.producer.ref), country: d.producer.country || '', role: d.producer.role };
        if (d.declaredArea !== undefined) st.declaredArea = d.declaredArea === null ? undefined : d.declaredArea;
        break;
      case 'plot.neighbour': {
        const ref = v1 ? '' : d.person || '';
        const name = v1 ? d.name : d.natural ? '' : who(ref);
        const key = d.natural ? 'natural:' + (d.side || '') + ':' + d.natural.toLowerCase() : v1 ? 'name:' + String(d.name).toLowerCase() : 'ref:' + ref;
        st.neighbours = st.neighbours.filter(n => n.key !== key);
        st.neighbours.push({ ...base, key, ref, name, natural: d.natural || '', side: d.side || '', status: d.status || 'agreed', note: d.note || '', cosigned: false, resolved: null });
        break;
      }
      case 'plot.witness': st.witnesses.push({ ...base, ref: v1 ? '' : d.person, name: v1 ? d.name : who(d.person), role: d.role || '', statement: d.statement || '' }); break;
      case 'plot.consent': {
        const grantee = d.grantee || d.sharedWith || '';
        st.consents = st.consents.filter(c => c.grantee.toLowerCase() !== grantee.toLowerCase());
        st.consents.push({ ...base, grantee, purpose: d.purpose || '', granted: d.granted !== false, until: d.until || '' });
        break;
      }
      case 'plot.note': st.notes.push({ ...base, text: d.text }); break;
      case 'plot.cosign': st.cosigns.push({ ...base, event: d.event, eventSeq: d.seq, keyId: d.keyId, publicKey: d.publicKey, signature: d.signature, signedAt: d.signedAt, signer: d.signer || '', signerName: who(d.signer) }); break;
      case 'plot.risk': st.risks.push({ ...base, service: d.service, version: d.version, date: d.date, results: d.results, responseHash: d.responseHash }); break;
      case 'plot.filing': st.filings.push({ ...base, reference: d.reference, verification: d.verification, operator: d.operator, date: d.date, kind: d.kind }); break;
      case 'plot.dispute-resolve':
        st.resolutions.push({ ...base, persons: d.persons || [], outcome: d.outcome, decision: d.decision, reference: d.reference });
        if (d.outcome !== 'unresolved') {
          for (const n of st.neighbours) if (n.ref && (d.persons || []).includes(n.ref) && n.status === 'disputed') { n.status = 'agreed'; n.resolved = { seq: ev.seq, outcome: d.outcome }; }
        }
        break;
      case 'plot.merge': st.merges.push({ ...base, kept: d.kept, discarded: d.discarded, decision: d.decision }); break;
    }
  }
  // A neighbour's statement counts as co-signed when their own key signed an event of this plot
  // that came after (or is) their statement.
  for (const n of st.neighbours) {
    if (n.ref && st.cosigns.some(c => c.signer === n.ref && c.eventSeq >= n.seq)) n.cosigned = true;
  }
  st.recorders = Array.from(recorders);
  st.areaHa = st.geometry ? Geo.areaHa(st.geometry) : 0;
  st.centroid = st.geometry ? Geo.centroid(st.geometry) : null;
  st.accuracies = st.fixes.map(f => f.acc).filter(a => Number.isFinite(a));
  return st;
}

/** Plot in the shape the geometry checks and the EUDR export expect. */
export function asGeoPlot(st) {
  return {
    id: st.id, name: st.name, producer: { name: st.producer.name, country: st.producer.country, ref: st.producer.ref }, commodity: st.commodity,
    declaredArea: st.declaredArea, geometry: st.geometry, method: st.method,
    evidence: st.accuracies && st.accuracies.length ? { accuracies: st.accuracies } : undefined
  };
}

/** Issues for one plot: geometry and EUDR details, plus how well the boundary is backed. */
export function checkRecord(st, opts = {}) {
  const issues = st.geometry ? Geo.checkPlot(asGeoPlot(st), { splitHolesOnExport: true, ...opts }) : [Geo.issue('error', 'no-geometry')];
  const disputed = st.neighbours.filter(n => n.status === 'disputed');
  if (disputed.length) issues.push(Geo.issue('warning', 'boundary-disputed', { n: disputed.length, names: disputed.map(n => n.name).filter(Boolean).join(', ') }));
  if (st.geometry && st.previousAreaHa > 0 && st.areaHa > 0) {
    const pct = Math.round(Math.abs(st.areaHa - st.previousAreaHa) / st.previousAreaHa * 100);
    if (pct > 20) issues.push(Geo.issue('warning', 'area-changed', { pct }));
  }
  return issues;
}

/** Ready for the EU file: has a location and no error. */
export function isReady(st, issues) {
  return !!st.geometry && !(issues || checkRecord(st)).some(i => i.level === 'error');
}

/**
 * How strong the evidence behind a plot is, as items a person can read.
 * Never a legal grade: it says what was recorded, not what is true.
 */
export function evidenceSummary(st) {
  const agreed = st.neighbours.filter(n => n.status === 'agreed').length;
  const disputed = st.neighbours.filter(n => n.status === 'disputed').length;
  const cosigned = st.neighbours.filter(n => n.cosigned).length;
  const measured = st.method === 'walk' || st.method === 'corners';
  const accOk = st.accuracies.length && Math.max(...st.accuracies) <= 10;
  const items = [
    { key: 'location', ok: !!st.geometry, params: { type: st.geometry ? st.geometry.type : '' } },
    { key: 'measured', ok: measured, params: { method: st.method } },
    { key: 'accuracy', ok: !!accOk, params: st.accuracies.length ? { min: Math.round(Math.min(...st.accuracies)), max: Math.round(Math.max(...st.accuracies)) } : {} },
    { key: 'neighbours', ok: agreed > 0 && !disputed, params: { agreed, disputed } },
    { key: 'cosigned', ok: cosigned > 0, params: { n: cosigned } },
    { key: 'witness', ok: st.witnesses.length > 0, params: { n: st.witnesses.length } },
    { key: 'consent', ok: st.consents.some(c => c.granted), params: { n: st.consents.filter(c => c.granted).length } }
  ];
  return { items, score: items.filter(i => i.ok).length, of: items.length };
}

/* ------------------------------------------------------------------ */
/* Passports                                                          */
/* ------------------------------------------------------------------ */

/** Summary of a v2 plot: refs only, no names, so it can be signed and later erased from. */
export function summaryOf(st) {
  if (st.version === 1) return summaryV1(st);
  const neighbours = st.neighbours.filter(n => !n.natural);
  return {
    id: st.id, name: st.name, producer: { ref: st.producer.ref, country: st.producer.country, role: st.producer.role },
    commodity: st.commodity, place: st.place,
    areaHa: Math.round(st.areaHa * 10000) / 10000, declaredArea: st.declaredArea,
    centroid: st.centroid, geometryType: st.geometry ? st.geometry.type : null, method: st.method || null,
    neighboursAgreed: neighbours.filter(n => n.status === 'agreed').map(n => n.ref),
    neighboursDisputed: neighbours.filter(n => n.status === 'disputed').map(n => n.ref),
    naturalBoundaries: st.neighbours.filter(n => n.natural).length,
    witnesses: st.witnesses.map(w => w.ref),
    cosignatures: st.cosigns.length
  };
}

/** The exact v1 summary, kept so v1 passports still verify. */
function summaryV1(st) {
  return {
    id: st.id, name: st.name, producer: { name: st.producer.name, country: st.producer.country }, commodity: st.commodity, place: st.place,
    areaHa: Math.round(st.areaHa * 10000) / 10000, declaredArea: st.declaredArea,
    centroid: st.centroid, geometryType: st.geometry ? st.geometry.type : null,
    neighboursAgreed: st.neighbours.filter(n => n.status === 'agreed').map(n => n.name),
    neighboursDisputed: st.neighbours.filter(n => n.status === 'disputed').map(n => n.name),
    witnesses: st.witnesses.map(w => w.name)
  };
}

/** Every person ref a plot's history mentions. */
export function refsOf(plot) {
  const refs = new Set();
  const add = (r) => { if (isRef(r)) refs.add(r); };
  for (const ev of plot.events) {
    add(ev.by);
    const d = ev.data || {};
    if (d.producer) add(d.producer.ref);
    add(d.person); add(d.signer);
    (d.persons || []).forEach(add);
  }
  return Array.from(refs);
}

function signedPartV2(doc) {
  return canonical({ format: doc.format, version: 2, plot: doc.plot.id, head: doc.head, count: doc.events.length, summary: sha256(canonical(doc.plot)), issuedAt: doc.issuedAt, issuer: doc.issuer });
}
function signedPartV1(doc) {
  return canonical({ format: doc.format, version: doc.version, plot: doc.plot, head: doc.head, count: doc.events ? doc.events.length : 0, issuedAt: doc.issuedAt, issuer: doc.issuer });
}

/**
 * Builds a passport file for one plot. With an identity, it is signed: the
 * signature covers the head of the hash chain, so it vouches for the whole history.
 * opts: { identity, people, disclose: true | false | [refs], issuedAt }
 */
export async function issuePassport(plot, opts = {}) {
  const chain = verifyChain(plot);
  if (!chain.ok) throw new Error('This plot record is damaged and cannot be issued (' + chain.reason + ' at entry ' + chain.brokenAt + ').');
  if (chain.version !== 2) throw new Error('Migrate this v1 plot to format v2 before issuing a passport.');
  const st = derivePlot(plot, opts.people);
  const identity = opts.identity || null;
  const refs = refsOf(plot);
  const wanted = opts.disclose === false ? [] : Array.isArray(opts.disclose) ? refs.filter(r => opts.disclose.includes(r)) : refs;
  const doc = {
    format: FORMAT, version: 2,
    plot: summaryOf(st),
    events: clone(plot.events),
    head: chain.head,
    people: disclosuresFor(opts.people, wanted),
    issuedAt: opts.issuedAt || new Date().toISOString(),
    issuer: identity ? { name: identity.name || '', organisation: identity.organisation || '', keyId: identity.keyId } : null,
    notice: NOTICE
  };
  if (identity) {
    doc.signature = { alg: SIG_ALG, keyId: identity.keyId, publicKey: publicJwk(identity.publicJwk), value: await signText(identity, signedPartV2(doc)) };
  }
  return doc;
}

/** Verifies the signature of a neighbour's co-signature event. */
export async function verifyCosign(plotId, c) {
  if (!c.publicKey || !c.signature) return false;
  if (keyFingerprint(c.publicKey) !== c.keyId) return false;
  const text = canonical({ ctx: COSIGN_CONTEXT, plot: plotId, seq: c.eventSeq, event: c.event, signer: c.signer || '', signedAt: c.signedAt });
  return (await verifyText(c.publicKey, c.signature, text)) === true;
}

/**
 * Checks a passport file anyone sent you. Works offline.
 * Returns { ok, version, chain, signature: 'valid'|'invalid'|'absent'|'unsupported', keyId, issuer, issuedAt,
 *           plot (derived, with disclosed names), people, cosigns, issues, problems: [{ code, params }] }.
 * opts: { directory } a verified key directory, to say who the key belongs to.
 */
export async function verifyPassport(input, opts = {}) {
  let doc = input;
  const problems = [];
  if (typeof input === 'string') {
    try { doc = JSON.parse(input); } catch { return { ok: false, problems: [{ code: 'v-not-json' }] }; }
  }
  if (!doc || doc.format !== FORMAT) return { ok: false, problems: [{ code: 'v-not-passport' }] };
  if (doc.version !== 1 && doc.version !== 2) return { ok: false, problems: [{ code: 'v-version', params: { version: doc.version } }] };
  const plotId = doc.plot && doc.plot.id;
  const plot = { id: plotId, events: Array.isArray(doc.events) ? doc.events : [] };
  const chain = verifyChain(plot);
  if (!chain.ok) problems.push({ code: 'v-chain', params: { at: chain.brokenAt || '?', reason: chain.reason } });
  else if (chain.head !== doc.head) problems.push({ code: 'v-head' });
  else if (chain.version !== doc.version) problems.push({ code: 'v-version-mismatch' });
  // Disclosures: each name must hash to its ref; a wrong one is ignored and reported.
  const people = {};
  const badDisclosures = [];
  if (doc.version === 2 && doc.people && typeof doc.people === 'object') {
    for (const ref of Object.keys(doc.people)) {
      const d = doc.people[ref];
      if (d && typeof d.name === 'string' && typeof d.salt === 'string' && personRef(d) === ref) people[ref] = { name: d.name, salt: d.salt };
      else badDisclosures.push(ref);
    }
    if (badDisclosures.length) problems.push({ code: 'v-disclosure', params: { n: badDisclosures.length } });
  }
  let st = null;
  if (chain.ok) {
    st = derivePlot(plot, people);
    if (canonical(summaryOf(st)) !== canonical(doc.plot)) problems.push({ code: 'v-summary' });
  }
  let signature = 'absent', keyId = null;
  if (doc.signature) {
    const sg = doc.signature;
    keyId = sg.publicKey ? keyFingerprint(sg.publicKey) : null;
    if (sg.alg !== SIG_ALG || !sg.publicKey || !sg.value) signature = 'invalid';
    else {
      const text = doc.version === 2 ? (doc.plot ? signedPartV2(doc) : '') : signedPartV1(doc);
      const good = text ? await verifyText(sg.publicKey, sg.value, text) : false;
      signature = good === null ? 'unsupported' : good ? 'valid' : 'invalid';
    }
    if (sg.keyId && keyId && sg.keyId !== keyId) problems.push({ code: 'v-key-code' });
    if (doc.version === 2 && doc.issuer && doc.issuer.keyId && keyId && doc.issuer.keyId !== keyId) problems.push({ code: 'v-key-code' });
    if (signature === 'invalid') problems.push({ code: 'v-signature' });
  }
  const cosigns = [];
  if (st) {
    for (const c of st.cosigns) {
      const target = plot.events[c.eventSeq - 1];
      const matches = !!target && target.hash === c.event;
      const valid = matches && await verifyCosign(plot.id, c);
      cosigns.push({ seq: c.seq, eventSeq: c.eventSeq, keyId: c.keyId, signer: c.signer, signerName: c.signerName, valid });
      if (!valid) problems.push({ code: 'v-cosign', params: { seq: c.seq } });
    }
  }
  let directory = null;
  if (opts.directory && keyId) {
    directory = lookupKey(opts.directory, keyId, doc.issuedAt);
    if (directory.status === 'revoked') problems.push({ code: 'v-revoked', params: { date: directory.revokedAt } });
  }
  const issues = st ? checkRecord(st) : [];
  const fatal = ['v-chain', 'v-head', 'v-summary', 'v-signature', 'v-key-code', 'v-version-mismatch', 'v-cosign', 'v-revoked'];
  const ok = chain.ok && !problems.some(p => fatal.includes(p.code));
  const erased = st ? refsOf(plot).filter(r => !people[r]).length : 0;
  return { ok, version: doc.version, chain, signature, keyId, issuer: doc.issuer || null, issuedAt: doc.issuedAt, plot: st, summary: doc.plot, people, erased, cosigns, directory, issues, problems, doc };
}

/* ------------------------------------------------------------------ */
/* Registers: many plots kept together, merged without a server       */
/* ------------------------------------------------------------------ */

export function emptyRegister() { return { format: REGISTER_FORMAT, version: VERSION, plots: [], people: {} }; }

export function exportRegister(reg, opts = {}) {
  const plots = reg.plots.map(p => {
    const o = { id: p.id, events: p.events };
    if (p.conflictOf) { o.conflictOf = p.conflictOf; o.localId = p.localId; }
    return o;
  });
  const refs = new Set();
  plots.forEach(p => refsOf(p).forEach(r => refs.add(r)));
  return { format: REGISTER_FORMAT, version: VERSION, exportedAt: new Date().toISOString(), plots, people: opts.people === false ? {} : disclosuresFor(reg.people, Array.from(refs)) };
}

export const plotKey = (p) => p.localId || p.id;

/**
 * Merges plots from another register or passport into this one.
 * A plot whose history extends ours replaces it; one that ours already contains is ignored;
 * one that went a different way is kept beside ours as a conflict copy for a person to decide.
 * Returns { added, updated, unchanged, conflicts, rejected, people }.
 */
export function mergeInto(reg, incoming) {
  const result = { added: [], updated: [], unchanged: [], conflicts: [], rejected: [], people: 0 };
  let list = [];
  if (incoming && incoming.format === FORMAT) list = [{ id: incoming.plot && incoming.plot.id, events: incoming.events }];
  else if (incoming && incoming.format === REGISTER_FORMAT) list = incoming.plots || [];
  else throw new Error('This is neither a Plot Passport nor a register backup.');
  reg.people = reg.people || {};
  const theirPeople = incoming.people && typeof incoming.people === 'object' ? incoming.people : {};
  for (const ref of Object.keys(theirPeople)) {
    const d = theirPeople[ref];
    if (!reg.people[ref] && d && typeof d.name === 'string' && typeof d.salt === 'string' && personRef(d) === ref) { reg.people[ref] = { name: d.name, salt: d.salt }; result.people++; }
  }
  for (const p of list) {
    const copy = { id: p && p.id, events: clone((p && p.events) || []) };
    const chain = verifyChain(copy);
    if (!chain.ok) { result.rejected.push({ id: copy.id, reason: chain.reason }); continue; }
    const idx = reg.plots.findIndex(x => x.id === copy.id && !x.conflictOf);
    if (idx < 0) { reg.plots.push(copy); result.added.push(copy.id); continue; }
    const ours = reg.plots[idx];
    const n = Math.min(ours.events.length, copy.events.length);
    let same = 0;
    while (same < n && ours.events[same].hash === copy.events[same].hash) same++;
    if (same === copy.events.length) result.unchanged.push(copy.id);
    else if (same === ours.events.length) { reg.plots[idx] = copy; result.updated.push(copy.id); }
    else {
      const theirHead = copy.events[copy.events.length - 1].hash;
      if (reg.plots.some(x => x.events.length && x.events[x.events.length - 1].hash === theirHead)) { result.unchanged.push(copy.id); continue; }
      reg.plots.push({ id: copy.id, events: copy.events, conflictOf: copy.id, localId: copy.id + '~' + randomCode(4) });
      result.conflicts.push({ id: copy.id, divergedAt: same + 1 });
    }
  }
  return result;
}

/** Conflict copies waiting for a decision, each with our version beside it. */
export function conflictsOf(reg) {
  return reg.plots.filter(p => p.conflictOf).map(theirs => ({ theirs, ours: reg.plots.find(x => x.id === theirs.conflictOf && !x.conflictOf) }));
}

/**
 * Settles a conflict. choice: 'ours' keeps ours, 'theirs' keeps theirs.
 * The decision is recorded as a plot.merge event on the kept history; the other version's head is named in it.
 */
export function resolveConflict(reg, localId, choice, opts = {}) {
  const i = reg.plots.findIndex(p => p.localId === localId && p.conflictOf);
  if (i < 0) throw new Error('No such conflict.');
  const theirs = reg.plots[i];
  const oi = reg.plots.findIndex(p => p.id === theirs.conflictOf && !p.conflictOf);
  const ours = reg.plots[oi];
  const head = (p) => p.events[p.events.length - 1].hash;
  reg.plots.splice(i, 1);
  let kept = ours, discarded = theirs;
  if (choice === 'theirs') {
    kept = { id: theirs.id, events: theirs.events };
    discarded = ours;
    reg.plots[reg.plots.indexOf(ours)] = kept;
  }
  if (plotVersion(kept) === 2) record(kept, 'plot.merge', { kept: head(kept), discarded: head(discarded), decision: opts.decision || '' }, opts);
  return kept;
}

/* ------------------------------------------------------------------ */
/* Migration from format v1                                           */
/* ------------------------------------------------------------------ */

/**
 * Rewrites a v1 plot as a v2 plot with the same id: names move to the people book,
 * and the first event names the v1 head so old v1 passports can be matched to it.
 */
export function migratePlot(v1plot, people) {
  const chain = verifyChain(v1plot);
  if (!chain.ok) throw new Error('The v1 record is damaged and cannot be migrated.');
  if (chain.version === 2) return v1plot;
  const out = { id: v1plot.id, events: [] };
  for (const ev of v1plot.events) {
    const d = ev.data || {};
    const opts = { ts: ev.ts, by: ev.by || '', people };
    switch (ev.type) {
      case 'plot.create': record(out, 'plot.create', { ...d, migratedFrom: { head: chain.head, count: chain.count } }, opts); break;
      case 'plot.geometry': record(out, 'plot.geometry', d, opts); break;
      case 'plot.update': record(out, 'plot.update', d, opts); break;
      case 'plot.neighbour': record(out, 'plot.neighbour', { name: d.name, side: d.side, status: d.status, note: d.note }, opts); break;
      case 'plot.witness': record(out, 'plot.witness', { name: d.name, role: d.role, statement: d.statement }, opts); break;
      case 'plot.consent': record(out, 'plot.consent', { grantee: d.sharedWith, purpose: d.purpose, granted: d.granted, until: d.until }, opts); break;
      case 'plot.note': record(out, 'plot.note', d, opts); break;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Spreadsheet                                                        */
/* ------------------------------------------------------------------ */

function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** One row per plot, for spreadsheets. */
export function registerCSV(plots, people) {
  const head = ['plot_id', 'name', 'producer', 'country', 'commodity', 'place', 'geometry', 'area_ha', 'declared_area_ha', 'centroid_lat', 'centroid_lon', 'method', 'accuracy_m',
    'neighbours_agreed', 'neighbours_disputed', 'cosignatures', 'witnesses', 'evidence', 'errors', 'warnings', 'ready', 'history_code'];
  const rows = plots.map(p => {
    const st = derivePlot(p, people);
    const issues = checkRecord(st);
    const ev = evidenceSummary(st);
    return [st.id, st.name, st.producer.name, st.producer.country, st.commodity, st.place, st.geometry ? st.geometry.type : '',
      st.geometry && st.geometry.type !== 'Point' ? st.areaHa.toFixed(4) : '', st.declaredArea != null ? st.declaredArea : '',
      st.centroid ? st.centroid[1] : '', st.centroid ? st.centroid[0] : '', st.method,
      st.accuracies.length ? Math.round(Math.min(...st.accuracies)) + '-' + Math.round(Math.max(...st.accuracies)) : '',
      st.neighbours.filter(n => n.status === 'agreed').length, st.neighbours.filter(n => n.status === 'disputed').length, st.cosigns.length, st.witnesses.length,
      ev.score + '/' + ev.of, issues.filter(i => i.level === 'error').length, issues.filter(i => i.level === 'warning').length,
      isReady(st, issues) ? 'yes' : 'no', fingerprint(st.head)];
  });
  return [head].concat(rows).map(r => r.map(csvEscape).join(',')).join('\n') + '\n';
}

/* ------------------------------------------------------------------ */
/* GPS capture helpers                                                */
/* ------------------------------------------------------------------ */

/** Average of GPS fixes taken at one corner, weighted by inverse variance. */
export function averageFixes(fixes) {
  const good = fixes.filter(f => Number.isFinite(f.lat) && Number.isFinite(f.lon));
  if (!good.length) return null;
  let w = 0, lat = 0, lon = 0;
  for (const f of good) {
    const acc = Number.isFinite(f.acc) && f.acc > 0 ? f.acc : 20;
    const wi = 1 / (acc * acc);
    w += wi; lat += f.lat * wi; lon += f.lon * wi;
  }
  const best = Math.min(...good.map(f => (Number.isFinite(f.acc) ? f.acc : Infinity)));
  // Averaging n fixes narrows the error, but GPS errors are correlated over short times: count at most 4.
  const acc = Number.isFinite(best) ? Math.max(1, best / Math.sqrt(Math.min(good.length, 4))) : undefined;
  return { lat: Geo.round6(lat / w), lon: Geo.round6(lon / w), acc: acc !== undefined ? Math.round(acc * 10) / 10 : undefined, n: good.length, t: good[good.length - 1].t };
}

/** Thins a walked track: drops fixes closer than minStep metres to the last kept one. */
export function thinTrack(fixes, minStep = 3) {
  const out = [];
  for (const f of fixes) {
    if (!out.length || Geo.distance([out[out.length - 1].lon, out[out.length - 1].lat], [f.lon, f.lat]) >= minStep) out.push(f);
  }
  return out;
}

/** Drops fixes recorded before the GPS first reached the target accuracy (indoor jumps before a walk). */
export function trimWarmup(fixes, target) {
  const i = fixes.findIndex(f => Number.isFinite(f.acc) && f.acc <= target);
  return i <= 0 ? fixes.slice() : fixes.slice(i);
}

/** Median speed in metres per second along a track; above 3 m/s the agent is probably in a vehicle. */
export function medianSpeed(fixes) {
  const v = [];
  for (let i = 1; i < fixes.length; i++) {
    const dt = (fixes[i].t - fixes[i - 1].t) / 1000;
    if (dt > 0) v.push(Geo.distance([fixes[i - 1].lon, fixes[i - 1].lat], [fixes[i].lon, fixes[i].lat]) / dt);
  }
  if (!v.length) return 0;
  v.sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/** Polygon from corner or track fixes (lat/lon objects). */
export function polygonFromFixes(fixes, simplifyMetres) {
  const ring = Geo.closeRing(fixes.map(f => [Geo.round6(f.lon), Geo.round6(f.lat)]));
  let r = Geo.dedupeRing(ring);
  if (simplifyMetres && Geo.openRing(r).length > 6) r = Geo.simplifyRing(r, simplifyMetres);
  return Geo.rewind({ type: 'Polygon', coordinates: [r] });
}

export { fingerprint };
