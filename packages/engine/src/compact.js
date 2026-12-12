/* Compact payloads that fit in a QR code.
 *  - PQ1: a signed summary of a passport, printed on the paper certificate. Scanning
 *    it with any phone camera opens the verification page, which checks it offline.
 *  - PCR1 / PCS1: a neighbour co-signature, exchanged between two phones with no network.
 *    The agent shows a request; the neighbour's phone shows the plot, the neighbour
 *    confirms, and their phone shows back a signed answer. */

import * as Geo from './geo.js';
import { canonical, keyFingerprint, publicJwk, signText, verifyText, b64urlFromText, textFromB64url, b64urlFromBytes, randomBytes, fingerprint } from './crypto.js';
import { COSIGN_CONTEXT, derivePlot, personRef, record, isRef } from './passport.js';

const QR_CONTEXT = 'plot-passport/qr/v1';

const hexToB64 = (hex) => b64urlFromBytes(new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16))));
function b64ToHex(b64) {
  const s = textFromB64urlBytes(b64);
  return Array.from(s).map(b => b.toString(16).padStart(2, '0')).join('');
}
function textFromB64urlBytes(b64) {
  const str = String(b64).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(b64).length + 3) % 4);
  if (typeof atob !== 'undefined') { const bin = atob(str); return Uint8Array.from(bin, c => c.charCodeAt(0)); }
  return new Uint8Array(Buffer.from(str, 'base64'));
}

function encode(arr) { return b64urlFromText(JSON.stringify(arr)); }
function decode(s) {
  const arr = JSON.parse(textFromB64url(s));
  if (!Array.isArray(arr)) throw new Error('Not a Plot Passport code.');
  return arr;
}

/** Pulls the payload out of a scanned text: a bare code or a verification link with #q=... */
export function extractPayload(text) {
  const t = String(text || '').trim();
  const m = t.match(/[#&?]q=([A-Za-z0-9_-]+)/);
  return m ? m[1] : t.replace(/^PP:/, '');
}

/* ------------------------------------------------------------------ */
/* PQ1: signed passport summary                                        */
/* ------------------------------------------------------------------ */

/**
 * Builds the QR code text for a passport. With the issuer's identity the summary is signed.
 * Fields: version, plot id, head, count, area (ha), lat, lon, country, commodity, issued at, issuer name, organisation.
 */
export async function compactPassport(doc, identity) {
  const s = doc.plot;
  const c = s.centroid || [0, 0];
  const fields = ['PQ1', s.id, hexToB64(doc.head), doc.events.length, s.areaHa || s.declaredArea || 0, c[1], c[0],
    (s.producer && s.producer.country) || '', s.commodity || '', String(doc.issuedAt || '').slice(0, 19), (doc.issuer && doc.issuer.name) || '', (doc.issuer && doc.issuer.organisation) || ''];
  if (!identity) return encode(fields);
  const pub = publicJwk(identity.publicJwk);
  const signed = fields.concat([pub.x, pub.y]);
  const sig = await signText(identity, canonical({ ctx: QR_CONTEXT, f: signed }));
  return encode(signed.concat([sig]));
}

/** Reads and checks a PQ1 code. Returns { ok, signed, valid, keyId, plotId, head, historyCode, count, areaHa, centroid, country, commodity, issuedAt, issuer }. */
export async function readCompactPassport(text) {
  let arr;
  try { arr = decode(extractPayload(text)); } catch { return { ok: false, problem: 'not-code' }; }
  if (arr[0] !== 'PQ1' || arr.length < 12) return { ok: false, problem: 'not-code' };
  const [, plotId, headB64, count, areaHa, lat, lon, country, commodity, issuedAt, issuerName, organisation] = arr;
  let head;
  try { head = b64ToHex(headB64); } catch { return { ok: false, problem: 'not-code' }; }
  const out = { ok: true, plotId, head, historyCode: fingerprint(head), count, areaHa, centroid: [lon, lat], country, commodity, issuedAt, issuer: { name: issuerName, organisation }, signed: false, valid: null, keyId: null };
  if (arr.length >= 15) {
    const pub = { kty: 'EC', crv: 'P-256', x: arr[12], y: arr[13] };
    out.signed = true;
    out.keyId = keyFingerprint(pub);
    out.publicKey = pub;
    out.valid = await verifyText(pub, arr[14], canonical({ ctx: QR_CONTEXT, f: arr.slice(0, 14) }));
    if (out.valid === false) out.ok = false;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* PCR1 / PCS1: neighbour co-signature                                 */
/* ------------------------------------------------------------------ */

/**
 * Request shown by the agent: the plot's history up to its latest entry (or the entry at seq),
 * with its boundary, for the neighbour to confirm. opts.person and opts.people name the neighbour
 * already recorded, so the co-signature is linked to their statement.
 */
export function cosignRequest(plot, opts = {}) {
  if (typeof opts === 'number') opts = { seq: opts };
  const seq = opts.seq;
  const ev = seq ? plot.events[seq - 1] : plot.events[plot.events.length - 1];
  if (!ev) throw new Error('No such entry in this plot.');
  const st = derivePlot({ id: plot.id, events: plot.events.slice(0, ev.seq) });
  let ring = [];
  if (st.geometry && st.geometry.type === 'Polygon') {
    let r = Geo.openRing(st.geometry.coordinates[0]);
    if (r.length > 16) r = Geo.openRing(Geo.simplifyRing(st.geometry.coordinates[0], 2)).slice(0, 16);
    ring = r.map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);
  } else if (st.geometry && st.geometry.type === 'Point') ring = [st.geometry.coordinates.map(x => Math.round(x * 1e5) / 1e5)];
  const d = opts.person && opts.people && opts.people[opts.person];
  const who = d && personRef(d) === opts.person ? [d.name, d.salt] : null;
  return encode(['PCR1', plot.id, ev.seq, ev.hash, Math.round(st.areaHa * 10000) / 10000, ring, st.place || '', st.commodity || '', who]);
}

export function readCosignRequest(text) {
  const arr = decode(extractPayload(text));
  if (arr[0] !== 'PCR1' || arr.length < 8) throw new Error('This is not a co-signature request.');
  const [, plotId, seq, event, areaHa, ring, place, commodity, who] = arr;
  if (!/^[0-9a-f]{64}$/.test(event)) throw new Error('This request is damaged.');
  const geometry = ring.length >= 3 ? { type: 'Polygon', coordinates: [Geo.closeRing(ring)] } : ring.length ? { type: 'Point', coordinates: ring[0] } : null;
  const person = Array.isArray(who) && who.length === 2 ? { name: String(who[0]), salt: String(who[1]) } : null;
  return { plotId, seq, event, areaHa, geometry, place, commodity, person };
}

/**
 * The neighbour's phone signs the request. name: how the neighbour wants to be named.
 * Returns the answer text to show back as a QR code.
 */
export async function signCosign(identity, requestText, { name = '', signedAt } = {}) {
  const req = readCosignRequest(requestText);
  const wanted = String(name || (req.person && req.person.name) || '').trim().slice(0, 120);
  // Keep the salt the agent used when the neighbour keeps the same name, so both records point to one person.
  const disclosure = req.person && req.person.name === wanted ? { name: wanted, salt: req.person.salt } : { name: wanted, salt: b64urlFromBytes(randomBytes(16)) };
  const signer = disclosure.name ? personRef(disclosure) : '';
  const at = signedAt || new Date().toISOString().slice(0, 19) + 'Z';
  const pub = publicJwk(identity.publicJwk);
  const sig = await signText(identity, canonical({ ctx: COSIGN_CONTEXT, plot: req.plotId, seq: req.seq, event: req.event, signer, signedAt: at }));
  return encode(['PCS1', req.plotId, req.seq, req.event, disclosure.name, disclosure.name ? disclosure.salt : '', at, pub.x, pub.y, sig]);
}

/** Reads a co-signature answer and checks its signature. */
export async function readCosign(text) {
  const arr = decode(extractPayload(text));
  if (arr[0] !== 'PCS1' || arr.length < 10) throw new Error('This is not a co-signature.');
  const [, plotId, seq, event, name, salt, signedAt, x, y, signature] = arr;
  const publicKey = { kty: 'EC', crv: 'P-256', x, y };
  const signer = name ? personRef({ name, salt }) : '';
  const valid = await verifyText(publicKey, signature, canonical({ ctx: COSIGN_CONTEXT, plot: plotId, seq, event, signer, signedAt }));
  return { plotId, seq, event, name, salt, signer, signedAt, publicKey, keyId: keyFingerprint(publicKey), signature, valid };
}

/**
 * Checks a co-signature answer against the plot and records it as a plot.cosign event.
 * opts: { people, by, ts }. Throws a readable error when it does not match.
 */
export async function acceptCosign(plot, answerText, opts = {}) {
  const c = await readCosign(answerText);
  if (c.plotId !== plot.id) throw new Error('This co-signature is for another plot.');
  const target = plot.events[c.seq - 1];
  if (!target || target.hash !== c.event) throw new Error('This co-signature is for a different version of the boundary.');
  if (c.valid !== true) throw new Error('The co-signature does not check out.');
  if (c.signer && opts.people) opts.people[c.signer] = { name: c.name, salt: c.salt };
  return record(plot, 'plot.cosign', { event: c.event, seq: c.seq, keyId: c.keyId, publicKey: c.publicKey, signature: c.signature, signedAt: c.signedAt, signer: isRef(c.signer) ? c.signer : undefined }, opts);
}
