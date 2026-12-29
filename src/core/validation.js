import { AppError } from './errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INLINE_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Patterns blocked from exports and redacted inside audit records.
const SECRET_PATTERNS = [
  { name: 'github_pat', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'github_fine_grained', re: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g },
  { name: 'private_key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g },
  { name: 'google_api_key', re: /\bAIza[0-9A-Za-z\-_]{30,}\b/g },
  { name: 'groq_api_key', re: /\bgsk_[A-Za-z0-9]{20,}\b/g },
  { name: 'openai_like_key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'aws_access_key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: 'slack_token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'bearer_secret', re: /Bearer\s+[A-Za-z0-9\-._~+/]{20,}=*/gi },
  { name: 'basic_auth_url', re: /https?:\/\/[^\s:/@]+:[^\s@]+@[^\s/]+/gi },
  { name: 'db_conn_secret', re: /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:/@]+:[^\s@]+@[^\s/]+/gi },
];

export function requireEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new AppError(400, 'INVALID_EMAIL', 'A valid email address is required.');
  }
  return email;
}

export function requireSlug(value, field = 'id') {
  const slug = String(value ?? '').trim();
  if (!SLUG_RE.test(slug) || slug.length > 80) {
    throw new AppError(400, 'INVALID_SLUG', `Invalid ${field}: use lowercase letters, numbers, and hyphens.`);
  }
  return slug;
}

export function requireText(value, field, { min = 1, max = 4000 } = {}) {
  const text = String(value ?? '').trim();
  if (text.length < min || text.length > max) {
    throw new AppError(400, 'INVALID_TEXT', `${field} must be between ${min} and ${max} characters.`);
  }
  return text;
}

export function requireEnum(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new AppError(400, 'INVALID_ENUM', `${field} must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

export function requireStringArray(value, field, { maxItems = 20, maxItemLen = 100 } = {}) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new AppError(400, 'INVALID_ARRAY', `${field} must be an array of strings.`);
  }
  if (value.length > maxItems) {
    throw new AppError(400, 'ARRAY_TOO_LARGE', `${field} must contain at most ${maxItems} items.`);
  }
  return value.map((item) => {
    if (typeof item !== 'string') {
      throw new AppError(400, 'INVALID_ARRAY_ITEM', `${field} entries must be strings.`);
    }
    const clean = item.trim();
    if (clean.length === 0 || clean.length > maxItemLen) {
      throw new AppError(400, 'INVALID_ARRAY_ITEM', `${field} entries must be 1..${maxItemLen} characters.`);
    }
    return clean;
  });
}

export function requireSafeHttpUrl(value, field = 'url') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 500) {
    throw new AppError(400, 'INVALID_URL', `${field} must be a valid http(s) URL string.`);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new AppError(400, 'INVALID_URL', `${field} is not a valid URL.`);
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new AppError(400, 'UNSAFE_URL_SCHEME', `${field} must use https:// or http://.`);
  }
  return parsed.toString();
}

export function parsePagination(searchParams, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const limitRaw = Number.parseInt(searchParams.get('limit') ?? String(defaultLimit), 10);
  const offsetRaw = Number.parseInt(searchParams.get('offset') ?? '0', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), maxLimit) : defaultLimit;
  const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;
  return { limit, offset };
}

export function findSecrets(text) {
  const input = String(text ?? '');
  const hits = [];
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    if (p.re.test(input)) hits.push(p.name);
  }
  return hits;
}

export function redactText(text) {
  let out = String(text ?? '');
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    out = out.replace(p.re, `[redacted:${p.name}]`);
  }
  INLINE_EMAIL_RE.lastIndex = 0;
  out = out.replace(INLINE_EMAIL_RE, '[redacted:email]');
  return out;
}

export function sanitizeFilename(name) {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? 'file';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  return cleaned.slice(0, 120) || 'file';
}
