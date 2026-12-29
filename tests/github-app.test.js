import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppJwt, createGithubAppClient } from '../src/modules/github-app-client.js';

test('GitHub App RS256 JWT signs validly and client caches short-lived installation token (no deleteRepo exposed)', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });

  const jwt = createAppJwt({ appId: '6446300', privateKeyPem: privatePem, nowEpochSec: 1700000000 });
  const [hdr, pay, sig] = jwt.split('.');
  assert.equal(crypto.createVerify('RSA-SHA256').update(`${hdr}.${pay}`).verify(publicPem, sig, 'base64url'), true);
  const decoded = JSON.parse(Buffer.from(pay, 'base64url').toString('utf8'));
  assert.equal(decoded.iss, '6446300');
  assert.equal(decoded.exp - decoded.iat, 600);

  let tokenCalls = 0;
  const fakeFetch = async (url) => {
    if (url.endsWith('/access_tokens')) {
      tokenCalls += 1;
      return new Response(JSON.stringify({ token: 'ghs_short_lived_mock', expires_at: new Date(Date.now() + 3600_000).toISOString() }), { status: 201 });
    }
    return new Response(JSON.stringify({ total_count: 0, repositories: [] }), { status: 200 });
  };

  const client = createGithubAppClient({
    appId: '6446300',
    installationId: '198899153',
    privateKeyPem: privatePem,
    org: 'N8N-DSC',
    fetchFn: fakeFetch,
  });
  assert.equal(client.deleteRepo, undefined, 'Client must NEVER expose automatic deleteRepo');
  const s1 = await client.verifyInstallation();
  const s2 = await client.verifyInstallation();
  assert.equal(s1.connected, true);
  assert.equal(s2.totalCount, 0);
  assert.equal(tokenCalls, 1, 'Installation token should be cached until near expiry');
});
