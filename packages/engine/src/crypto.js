/* Hashing, canonical JSON, encodings and ECDSA P-256 signatures.
 * SHA-256 is implemented in plain JavaScript so hashes work everywhere, even
 * on pages served without https. Signatures use the standard WebCrypto API. */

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

export function utf8(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

/** SHA-256 of a string (UTF-8) or bytes, as 64 lowercase hex characters. */
export function sha256(message) {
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

/**
 * Canonical JSON: object keys sorted by UTF-16 code units, no spaces, undefined members dropped,
 * numbers as JavaScript prints them. The same data always gives the same text and hash.
 */
export function canonical(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Invalid number');
    return JSON.stringify(v === undefined ? null : v);
  }
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

/** Short readable code: 4 groups of 4 hex characters. */
export function fingerprint(hash) {
  const h = String(hash || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 16);
  return (h.match(/.{1,4}/g) || []).join('-');
}

function cryptoObj() {
  return (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
}

export function randomBytes(n) {
  const arr = new Uint8Array(n);
  const c = cryptoObj();
  if (c && c.getRandomValues) c.getRandomValues(arr);
  else throw new Error('No secure random source is available.');
  return arr;
}

/** Random code from an alphabet without look-alike characters (no 0/O, 1/I/L). */
export function randomCode(len) {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const arr = randomBytes(len * 2);
  let out = '';
  for (let i = 0; i < arr.length && out.length < len; i++) {
    if (arr[i] < 248) out += alphabet[arr[i] % alphabet.length]; // 248 = 8 x 31, no modulo bias
  }
  while (out.length < len) out += alphabet[randomBytes(1)[0] % alphabet.length];
  return out;
}

export function b64urlFromBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function bytesFromB64url(s) {
  const str = String(s);
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  if (typeof atob !== 'undefined') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function b64urlFromText(text) { return b64urlFromBytes(utf8(text)); }
export function textFromB64url(s) {
  const bytes = bytesFromB64url(s);
  return typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : Buffer.from(bytes).toString('utf8');
}

/* ------------------------------------------------------------------ */
/* Keys and signatures                                                */
/* ------------------------------------------------------------------ */

export const SIG_ALG = 'ECDSA-P256-SHA256';
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };

function subtle() {
  const c = cryptoObj();
  return c && c.subtle ? c.subtle : null;
}

export function hasWebCrypto() { return !!subtle(); }

export function publicJwk(jwk) { return { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }; }

/** Key code: fingerprint of the canonical public key, XXXX-XXXX-XXXX-XXXX. */
export function keyFingerprint(jwk) { return fingerprint(sha256(canonical(publicJwk(jwk)))); }

/**
 * New signing identity. With extractable false (the default) the private key is a
 * non-extractable CryptoKey that can be stored in IndexedDB but never read back.
 * Returns { name, organisation, publicJwk, keyId, createdAt, privateKey, privateJwk? }.
 */
export async function generateIdentity({ name = '', organisation = '', extractable = false } = {}) {
  const s = subtle();
  if (!s) throw new Error('This browser cannot create signing keys. Open the app over https or in a recent browser.');
  const pair = await s.generateKey(EC, extractable, ['sign', 'verify']);
  const pub = publicJwk(await s.exportKey('jwk', pair.publicKey));
  const id = {
    name: String(name).trim().slice(0, 120), organisation: String(organisation).trim().slice(0, 120),
    publicJwk: pub, keyId: keyFingerprint(pub), createdAt: Date.now(), privateKey: pair.privateKey
  };
  if (extractable) id.privateJwk = await s.exportKey('jwk', pair.privateKey);
  return id;
}

/** Identity from a stored private JWK (command line, tests, legacy v1 storage). */
export async function identityFromJwk(privateJwk, meta = {}) {
  const s = subtle();
  if (!s) throw new Error('WebCrypto is not available.');
  const privateKey = await s.importKey('jwk', privateJwk, EC, false, ['sign']);
  const pub = publicJwk(privateJwk);
  return { name: meta.name || '', organisation: meta.organisation || '', publicJwk: pub, keyId: keyFingerprint(pub), createdAt: meta.createdAt || Date.now(), privateKey, privateJwk };
}

/** Signs text with an identity; returns the base64url signature (64 bytes, r||s). */
export async function signText(identity, text) {
  const s = subtle();
  if (!s) throw new Error('This browser cannot sign. Use a recent browser over https.');
  let key = identity.privateKey;
  if (!key && identity.privateJwk) key = await s.importKey('jwk', identity.privateJwk, EC, false, ['sign']);
  if (!key) throw new Error('This identity has no private key on this device.');
  const sig = await s.sign(SIGN, key, utf8(text));
  return b64urlFromBytes(new Uint8Array(sig));
}

/** Verifies a base64url signature over text with a public JWK. Returns true, false or null (no WebCrypto). */
export async function verifyText(pubJwk, signature, text) {
  const s = subtle();
  if (!s) return null;
  try {
    const key = await s.importKey('jwk', publicJwk(pubJwk), EC, false, ['verify']);
    return await s.verify(SIGN, key, bytesFromB64url(signature), utf8(text));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Organisation data keys (end-to-end encryption of names for sync)   */
/* ------------------------------------------------------------------ */

/** AES-GCM key derived from an organisation passphrase (PBKDF2, 210,000 rounds, SHA-256). */
export async function deriveDataKey(passphrase, saltB64) {
  const s = subtle();
  if (!s) throw new Error('WebCrypto is not available.');
  const base = await s.importKey('raw', utf8(String(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey({ name: 'PBKDF2', salt: bytesFromB64url(saltB64), iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJSON(key, value) {
  const s = subtle();
  const iv = randomBytes(12);
  const ct = await s.encrypt({ name: 'AES-GCM', iv }, key, utf8(JSON.stringify(value)));
  return { alg: 'A256GCM', iv: b64urlFromBytes(iv), ct: b64urlFromBytes(new Uint8Array(ct)) };
}

export async function decryptJSON(key, box) {
  const s = subtle();
  const pt = await s.decrypt({ name: 'AES-GCM', iv: bytesFromB64url(box.iv) }, key, bytesFromB64url(box.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
