/* Key directories: an organisation publishes the public keys of its field agents,
 * signed with the organisation's own key, with revocations and their dates.
 * A verifier can then say "this key belongs to X according to Y's directory". */

import { canonical, SIG_ALG, keyFingerprint, publicJwk, signText, verifyText } from './crypto.js';

export const DIRECTORY_FORMAT = 'plot-passport-key-directory';

const str = (x, max = 160) => String(x == null ? '' : x).trim().slice(0, max);

export function createDirectory(organisation) {
  return { format: DIRECTORY_FORMAT, version: 1, organisation: { name: str(organisation && organisation.name), country: str(organisation && organisation.country, 2).toUpperCase(), website: str(organisation && organisation.website, 200) }, keys: [] };
}

/** Adds or updates an agent's key. entry: { publicKey, holder, role, added } */
export function addKey(dir, entry) {
  const pub = publicJwk(entry.publicKey || {});
  if (!pub.x || !pub.y) throw new Error('This is not a public key.');
  const keyId = keyFingerprint(pub);
  const existing = dir.keys.find(k => k.keyId === keyId);
  const rec = { keyId, publicKey: pub, holder: str(entry.holder, 120), role: str(entry.role, 80), added: str(entry.added || new Date().toISOString().slice(0, 10), 10) };
  if (existing) Object.assign(existing, rec);
  else dir.keys.push(rec);
  return keyId;
}

/** Marks a key as revoked from a date (YYYY-MM-DD). Past signatures stay valid as "signed before revocation". */
export function revokeKey(dir, keyId, { date, reason } = {}) {
  const k = dir.keys.find(x => x.keyId === keyId);
  if (!k) throw new Error('This key is not in the directory.');
  k.revoked = str(date || new Date().toISOString().slice(0, 10), 10);
  if (reason) k.reason = str(reason, 200);
  return k;
}

function signedPart(dir) {
  const { signature, ...rest } = dir;
  return canonical(rest);
}

/** Signs the directory with the organisation's identity. */
export async function signDirectory(dir, identity, issuedAt) {
  const doc = { ...JSON.parse(JSON.stringify(dir)), issuedAt: issuedAt || new Date().toISOString() };
  delete doc.signature;
  doc.signature = { alg: SIG_ALG, keyId: identity.keyId, publicKey: publicJwk(identity.publicJwk), value: await signText(identity, signedPart(doc)) };
  return doc;
}

/** Checks a directory's signature. Returns { ok, keyId, organisation, problems }. */
export async function verifyDirectory(doc) {
  if (!doc || doc.format !== DIRECTORY_FORMAT || !Array.isArray(doc.keys)) return { ok: false, problems: ['not-directory'] };
  if (!doc.signature || !doc.signature.publicKey) return { ok: false, problems: ['unsigned'] };
  const keyId = keyFingerprint(doc.signature.publicKey);
  const good = await verifyText(doc.signature.publicKey, doc.signature.value, signedPart(doc));
  const problems = [];
  if (good === false) problems.push('signature');
  if (doc.signature.keyId && doc.signature.keyId !== keyId) problems.push('key-code');
  for (const k of doc.keys) if (keyFingerprint(k.publicKey) !== k.keyId) problems.push('entry:' + k.keyId);
  return { ok: good !== false && !problems.length, unsupported: good === null, keyId, organisation: doc.organisation, problems };
}

/**
 * What a directory says about a key at the time something was signed.
 * status: 'listed' | 'revoked' (signed on or after revocation) | 'revoked-later' (signed before) | 'unknown'
 */
export function lookupKey(doc, keyId, signedAt) {
  const k = doc && Array.isArray(doc.keys) ? doc.keys.find(x => x.keyId === keyId) : null;
  if (!k) return { status: 'unknown', organisation: doc && doc.organisation ? doc.organisation.name : '' };
  const base = { holder: k.holder, role: k.role, organisation: doc.organisation ? doc.organisation.name : '', added: k.added };
  if (!k.revoked) return { status: 'listed', ...base };
  const day = String(signedAt || '').slice(0, 10);
  return { status: day && day < k.revoked ? 'revoked-later' : 'revoked', revokedAt: k.revoked, reason: k.reason || '', ...base };
}
