import crypto from 'node:crypto';
import fs from 'node:fs';
import { AppError } from '../core/errors.js';

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'N8N-DSC-Project-Unbound/0.1';

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

/**
 * Generates a short-lived RS256 JWT (9 min max) for GitHub App authentication.
 * Uses -60s iat skew allowance per GitHub App docs.
 */
export function createAppJwt({ appId, privateKeyPem, nowEpochSec = Math.floor(Date.now() / 1000) }) {
  if (!appId || !privateKeyPem) {
    throw new AppError(400, 'GITHUB_APP_CONFIG_MISSING', 'appId and privateKeyPem are required.');
  }
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    iat: nowEpochSec - 60,
    exp: nowEpochSec + 9 * 60,
    iss: String(appId),
  }));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createSign('RSA-SHA256').update(signingInput).sign(privateKeyPem, 'base64url');
  return `${signingInput}.${sig}`;
}

export function loadPrivateKeyPem({ privateKeyPath = '', privateKeyPem = '' }) {
  if (privateKeyPem && privateKeyPem.includes('BEGIN')) {
    return privateKeyPem.replace(/\\n/g, '\n');
  }
  if (!privateKeyPath || !fs.existsSync(privateKeyPath)) {
    throw new AppError(503, 'GITHUB_APP_KEY_MISSING', 'GitHub App private key file is missing or not configured.');
  }
  return fs.readFileSync(privateKeyPath, 'utf8');
}

/**
 * Zero-dependency GitHub App installation client.
 * - Uses short-lived installation access tokens (never long-lived PATs).
 * - Intentionally omits any repository-deletion method.
 */
export function createGithubAppClient({
  appId,
  installationId,
  privateKeyPath = '',
  privateKeyPem = '',
  org = 'N8N-DSC',
  fetchFn = globalThis.fetch,
}) {
  let cachedToken = null;
  let cachedExpiresAtMs = 0;

  async function getInstallationToken() {
    if (cachedToken && Date.now() < cachedExpiresAtMs - 120_000) {
      return cachedToken;
    }
    if (!appId || !installationId) {
      throw new AppError(503, 'GITHUB_APP_NOT_CONFIGURED', 'GITHUB_APP_ID and GITHUB_APP_INSTALLATION_ID are required.');
    }
    const pem = loadPrivateKeyPem({ privateKeyPath, privateKeyPem });
    const jwt = createAppJwt({ appId, privateKeyPem: pem });
    const res = await fetchFn(`${GITHUB_API}/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${jwt}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': USER_AGENT,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      throw new AppError(res.status || 502, 'GITHUB_TOKEN_ERROR', data.message || 'Failed to obtain installation token.');
    }
    cachedToken = data.token;
    cachedExpiresAtMs = Date.parse(data.expires_at ?? '') || Date.now() + 45 * 60_000;
    return cachedToken;
  }

  async function ghRequest(pathname, { method = 'GET', body = null } = {}) {
    const token = await getInstallationToken();
    const res = await fetchFn(`${GITHUB_API}${pathname}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': USER_AGENT,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 404) return { ok: false, status: 404, data: null };
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new AppError(res.status, 'GITHUB_API_ERROR', data?.message || `GitHub API error ${res.status}`);
    }
    return { ok: true, status: res.status, data };
  }

  return {
    org,
    getInstallationToken,
    async verifyInstallation() {
      const { data } = await ghRequest('/installation/repositories?per_page=100');
      return {
        connected: true,
        org,
        totalCount: data?.total_count ?? 0,
        repositories: (data?.repositories ?? []).map((r) => r.full_name),
        tokenExpiresAt: new Date(cachedExpiresAtMs).toISOString(),
      };
    },
    async getRepo({ repoFullName }) {
      const res = await ghRequest(`/repos/${repoFullName}`);
      if (res.status === 404) return null;
      const rulesRes = await ghRequest(`/repos/${repoFullName}/rulesets`).catch(() => ({ data: [] }));
      const rulesActive = Array.isArray(rulesRes.data) && rulesRes.data.some((r) => r.enforcement === 'active');
      return {
        id: res.data.id,
        fullName: res.data.full_name,
        defaultBranch: res.data.default_branch,
        private: res.data.private,
        rulesActive,
      };
    },
    async createRepoFromTemplate({ repoFullName, isPrivate = true }) {
      const [owner, name] = repoFullName.split('/');
      if (!owner || !name) throw new AppError(400, 'INVALID_REPO_NAME', 'repoFullName must be owner/name.');
      const res = await ghRequest(`/orgs/${encodeURIComponent(owner)}/repos`, {
        method: 'POST',
        body: { name, private: isPrivate, auto_init: true, default_branch: 'main' },
      });
      return { id: res.data.id, fullName: res.data.full_name };
    },
    async applyRulesetAndCodeowners({ repoFullName }) {
      await ghRequest(`/repos/${repoFullName}/rulesets`, {
        method: 'POST',
        body: {
          name: 'protect-main',
          target: 'branch',
          enforcement: 'active',
          conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
          rules: [
            { type: 'deletion' },
            { type: 'non_fast_forward' },
            { type: 'pull_request', parameters: { required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_code_owner_review: false } },
          ],
        },
      });
      return true;
    },
  };
}
