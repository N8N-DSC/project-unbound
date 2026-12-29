/**
 * Pure Web Crypto module for Cloudflare Workers (`workerd`).
 * Zero Node.js dependencies; strictly async.
 *
 * Password hashing note (ADR-0002):
 * - Workers `workerd` caps PBKDF2 at 100,000 iterations and does not support native scrypt.
 * - Benchmark ACTUAL deployed CPU ms via `benchmarkCrypto()` before committing to password auth.
 * - Magic-link (Brevo) + GitHub OAuth use < 1 ms SHA-256/HMAC CPU.
 */

const enc = new TextEncoder();

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex) {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToBase64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function base64urlToBytes(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replaceAll('-', '+').replaceAll('_', '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(byteLen = 32) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return bytesToBase64url(buf);
}

export function newId(prefix = 'id') {
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  return `${prefix}_${bytesToHex(buf)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function timingSafeEqualStr(a, b) {
  const ab = enc.encode(String(a ?? ''));
  const bb = enc.encode(String(b ?? ''));
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export async function sha256Hex(input) {
  const data = typeof input === 'string' ? enc.encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacSha256Hex(input, secret) {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(input));
  return bytesToHex(new Uint8Array(sig));
}

export async function hmacSha256Base64url(input, secret) {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(input));
  return bytesToBase64url(new Uint8Array(sig));
}

export async function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${await hmacSha256Hex(rawBody, secret)}`;
  return timingSafeEqualStr(signatureHeader, expected);
}

export async function signSessionToken(payload, secret, ttlSeconds = 86400) {
  if (!secret || secret.length < 16) throw new Error('SESSION_SECRET must be at least 16 characters.');
  const iat = Math.floor(Date.now() / 1000);
  const body = bytesToBase64url(enc.encode(JSON.stringify({ ...payload, iat, exp: iat + ttlSeconds })));
  const sig = await hmacSha256Base64url(body, secret);
  return `${body}.${sig}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = await hmacSha256Base64url(body, secret);
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(base64urlToBytes(body)));
    if (typeof data.exp !== 'number' || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function hashPasswordPbkdf2(password, iterations = 100_000) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw new Error('Password must be 8-256 characters.');
  }
  const safeIter = Math.max(10_000, Math.min(100_000, Math.floor(Number(iterations) || 100_000)));
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: safeIter, hash: 'SHA-256' }, key, 256);
  return `pbkdf2-sha256:v2:${safeIter}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPasswordVersioned(password, storedHash) {
  if (typeof password !== 'string' || password.length > 256 || !storedHash) return { ok: false, unsupported: false };
  if (storedHash.startsWith('pbkdf2-sha256:v2:')) {
    const [, , iterStr, saltHex, hashHex] = storedHash.split(':');
    const iterations = Number(iterStr);
    const salt = hexToBytes(saltHex);
    const expected = hexToBytes(hashHex);
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000 || !salt || !expected) {
      return { ok: false, unsupported: true };
    }
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, expected.length * 8));
    if (bits.length !== expected.length) return { ok: false, unsupported: false };
    let diff = 0;
    for (let i = 0; i < bits.length; i += 1) diff |= bits[i] ^ expected[i];
    return { ok: diff === 0, unsupported: false };
  }
  if (storedHash.startsWith('scrypt:')) {
    // scrypt is not natively available in workerd; prompt magic-link reset instead of crashing.
    return { ok: false, unsupported: true };
  }
  return { ok: false, unsupported: false };
}

export async function benchmarkCrypto() {
  const results = {};
  const tSha = performance.now();
  await sha256Hex('unbound-bench-magic-link-token');
  results.sha256_ms = Number((performance.now() - tSha).toFixed(3));

  const tHmac = performance.now();
  await hmacSha256Base64url('payload.test', 'bench-secret-key-0123456789abcdef');
  results.hmac_sha256_ms = Number((performance.now() - tHmac).toFixed(3));

  for (const iter of [25_000, 50_000, 100_000]) {
    const t0 = performance.now();
    try {
      await hashPasswordPbkdf2('BenchPass123!', iter);
      results[`pbkdf2_${iter}_ms`] = Number((performance.now() - t0).toFixed(3));
    } catch (err) {
      results[`pbkdf2_${iter}_error`] = String(err?.message ?? err);
    }
  }
  return results;
}
