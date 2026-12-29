import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validateMitText, validateDcoText, verifyRepositoryLicensing } from '../scripts/check-license.js';
import { validateCommitDco, validateCommitsDco, formatDcoReport, safeLogText } from '../scripts/verify-dco.js';
import { scanContent, isForbiddenPath } from '../scripts/scan-secrets.js';

const root = path.resolve(import.meta.dirname, '..');

test('MIT licence validation accepts canonical MIT text and rejects tampering or missing copyright', () => {
  const validMit = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  assert.deepEqual(validateMitText(validMit), []);

  // Missing copyright notice
  const noCopyright = validMit.replace(/^Copyright.*$/m, '');
  assert.ok(validateMitText(noCopyright).some((e) => /copyright notice/i.test(e)));

  // Placeholder copyright holder
  const placeholder = validMit.replace(/^Copyright.*$/m, 'Copyright (c) 2026 [Your Name]');
  assert.ok(validateMitText(placeholder).some((e) => /placeholder/i.test(e)));

  // Modified MIT terms (invalid restriction injected)
  const tampered = validMit.replace('without restriction', 'for non-commercial use only');
  assert.ok(validateMitText(tampered).some((e) => /differs from canonical/i.test(e)));

  // Empty file
  assert.ok(validateMitText('').length > 0);
});

test('DCO v1.1 validation accepts verbatim official text and rejects missing/modified clauses', () => {
  const validDco = fs.readFileSync(path.join(root, 'DCO'), 'utf8');
  assert.deepEqual(validateDcoText(validDco), []);

  // Missing clause (d)
  const truncated = validDco.slice(0, validDco.indexOf('(d)'));
  assert.ok(validateDcoText(truncated).some((e) => /\(d\)/.test(e)));

  // Modified wording
  const altered = validDco.replace('changing it is not allowed.', 'changing it is permitted.');
  assert.ok(validateDcoText(altered).length > 0);

  // Missing / empty DCO
  assert.ok(validateDcoText('').length > 0);
});

test('repository licensing, DCO, templates, docs, and generated catalogues are consistent', () => {
  const res = verifyRepositoryLicensing(root);
  assert.equal(res.valid, true, res.errors.join('\n'));
  assert.deepEqual(res.errors, []);

  // Social preview SVG exists and contains zero secrets / script tags
  const sp = fs.readFileSync(path.join(root, '.github', 'social-preview.svg'), 'utf8');
  assert.ok(sp.includes('width="1280"') && sp.includes('height="640"'));
  assert.ok(!/<script\b|<foreignObject\b/i.test(sp));
  assert.deepEqual(scanContent(sp, '.github/social-preview.svg'), []);
});

test('DCO commit verification handles valid, missing, malformed, mismatched, duplicate, mixed, and control-char cases', () => {
  // 1. Valid sign-off (case-insensitive email & name match)
  const valid = validateCommitDco({
    sha: '11111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    authorName: 'Asha Verma',
    authorEmail: 'Asha@Example.org',
    subject: 'docs: add guide',
    message: 'docs: add guide\n\nSigned-off-by: asha verma <asha@example.org>',
    parentCount: 1,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.status, 'PASS');

  // 2. Missing sign-off
  const missing = validateCommitDco({
    sha: '22222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    authorName: 'Asha Verma',
    authorEmail: 'asha@example.org',
    subject: 'feat: unsigned commit',
    message: 'feat: unsigned commit\n\nNo trailer here.',
    parentCount: 1,
  });
  assert.equal(missing.ok, false);
  assert.ok(missing.reasons.some((r) => /Missing Signed-off-by/i.test(r)));

  // 3. Malformed sign-off & placeholder identity
  const malformed = validateCommitDco({
    sha: '33333333cccccccccccccccccccccccccccccccc',
    authorName: 'Asha Verma',
    authorEmail: 'asha@example.org',
    subject: 'fix: bad trailer',
    message: 'fix: bad trailer\n\nSigned-off-by: Asha Verma (no email)',
    parentCount: 1,
  });
  assert.equal(malformed.ok, false);
  assert.ok(malformed.reasons.some((r) => /Malformed/i.test(r)));

  const placeholder = validateCommitDco({
    sha: '44444444dddddddddddddddddddddddddddddddd',
    authorName: 'Your Name',
    authorEmail: 'you@example.com',
    subject: 'chore: placeholder',
    message: 'chore: placeholder\n\nSigned-off-by: Your Name <you@example.com>',
    parentCount: 1,
  });
  assert.equal(placeholder.ok, false);
  assert.ok(placeholder.reasons.some((r) => /Malformed/i.test(r)));

  // 4. Incorrect author / sign-off identity mismatch
  const mismatch = validateCommitDco({
    sha: '55555555eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    authorName: 'Asha Verma',
    authorEmail: 'asha@example.org',
    subject: 'feat: wrong signoff',
    message: 'feat: wrong signoff\n\nSigned-off-by: Other Person <other@example.org>',
    parentCount: 1,
  });
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.reasons.some((r) => /does not match commit author/i.test(r)));

  // 5. Duplicate trailers
  const dup = validateCommitDco({
    sha: '66666666ffffffffffffffffffffffffffffffff',
    authorName: 'Asha Verma',
    authorEmail: 'asha@example.org',
    subject: 'docs: dup trailer',
    message: 'docs: dup trailer\n\nSigned-off-by: Asha Verma <asha@example.org>\nSigned-off-by: Asha Verma <asha@example.org>',
    parentCount: 1,
  });
  assert.equal(dup.ok, false);
  assert.ok(dup.reasons.some((r) => /Duplicate/i.test(r)));

  // 6. Multiple valid commits
  const allValid = validateCommitsDco([
    {
      sha: 'aaaa111100000000000000000000000000000000',
      authorName: 'Asha Verma',
      authorEmail: 'asha@example.org',
      subject: 'feat: one',
      message: 'feat: one\n\nSigned-off-by: Asha Verma <asha@example.org>',
      parentCount: 1,
    },
    {
      sha: 'bbbb222200000000000000000000000000000000',
      authorName: 'Rohan Nair',
      authorEmail: 'rohan@example.org',
      subject: 'feat: two',
      message: 'feat: two\n\nCo-authored-by: Asha Verma <asha@example.org>\nSigned-off-by: Rohan Nair <rohan@example.org>',
      parentCount: 1,
    },
  ]);
  assert.equal(allValid.ok, true);
  assert.equal(allValid.passed, 2);

  // 7. Mixed valid + invalid commits + safe merge skip
  const mixed = validateCommitsDco(
    [
      {
        sha: 'cccc333300000000000000000000000000000000',
        authorName: 'Asha Verma',
        authorEmail: 'asha@example.org',
        subject: 'ok commit',
        message: 'ok commit\n\nSigned-off-by: Asha Verma <asha@example.org>',
        parentCount: 1,
      },
      {
        sha: 'dddd444400000000000000000000000000000000',
        authorName: 'Rohan Nair',
        authorEmail: 'rohan@example.org',
        subject: 'bad\x1b[31m\ncommit',
        message: 'bad\x1b[31m\ncommit',
        parentCount: 1,
      },
      {
        sha: 'eeee555500000000000000000000000000000000',
        authorName: 'GitHub',
        authorEmail: 'noreply@github.com',
        subject: 'Merge branch main into feat',
        message: 'Merge branch main into feat',
        parentCount: 2,
      },
    ],
    { ignoreMerges: true },
  );
  assert.equal(mixed.ok, false);
  assert.equal(mixed.passed, 1);
  assert.equal(mixed.skipped, 1);
  assert.equal(mixed.failedCount, 1);

  // 8. Safe error reporting strips control chars and never crashes
  const report = formatDcoReport(mixed);
  assert.ok(report.includes('dddd4444'));
  assert.ok(report.includes('git commit --amend -s'));
  assert.ok(!report.includes('\x1b'));
  assert.equal(safeLogText('hello\x07\x1b[2Jworld'), 'hello [2Jworld');
});

test('secret scanner flags sensitive paths and real-shaped tokens without echoing values', () => {
  assert.equal(isForbiddenPath('.env'), true);
  assert.equal(isForbiddenPath('.env.pilot'), true);
  assert.equal(isForbiddenPath('.env.example'), false);
  assert.equal(isForbiddenPath('.env.pilot.example'), false);
  assert.equal(isForbiddenPath('backups/unbound-app.pem.enc'), true);
  assert.equal(isForbiddenPath('data/unbound.db'), true);
  assert.equal(isForbiddenPath('unbound-app.pem'), true);

  // Construct synthetic tokens dynamically so the test file itself has no literal secret pattern.
  const fakeBrevo = 'xkeysib-' + 'a1b2c3d4e5f6g7h8i9j0k1l2m3';
  const fakeNvidia = 'nvapi-' + 'z9y8x7w6v5u4t3s2r1q0p9o8n7';
  const brevoHits = scanContent(`BREVO_API_KEY=${fakeBrevo}`, 'src/demo.js');
  assert.ok(brevoHits.includes('brevo_api_key'));
  assert.ok(!brevoHits.some((h) => h.includes(fakeBrevo)));

  const nvidiaHits = scanContent(`const k = "${fakeNvidia}";`, 'src/demo.js');
  assert.ok(nvidiaHits.includes('nvidia_api_key'));

  // Empty .env.example assignment followed by next key must NOT false-positive
  assert.deepEqual(scanContent('GITHUB_APP_PRIVATE_KEY=\nGITHUB_WEBHOOK_SECRET=\n', '.env.example'), []);
});

test('GitHub Actions workflows pin actions to 40-char commit SHAs and use least-privilege permissions', () => {
  const wfDir = path.join(root, '.github', 'workflows');
  for (const name of ['ci.yml', 'dco.yml', 'd1-backup-and-health.yml']) {
    const yml = fs.readFileSync(path.join(wfDir, name), 'utf8');
    assert.ok(/^permissions:/m.test(yml), `${name} must declare explicit permissions`);
    assert.ok(!/write-all|contents:\s*write/i.test(yml), `${name} must stay least-privilege`);
    const usesMatches = [...yml.matchAll(/uses:\s*([^\s]+)/g)].map((m) => m[1]);
    assert.ok(usesMatches.length >= 1, `${name} should use pinned actions`);
    for (const ref of usesMatches) {
      assert.match(ref, /@[0-9a-f]{40}$/, `${name} action must be pinned to 40-char SHA: ${ref}`);
    }
  }
});

test('Gate 0 safeguards: backup private-repo guard, fail-closed uploads, contributor copyright, and WebP hashes', async () => {
  const { createHash } = await import('node:crypto');

  // 1. Encrypted D1 backup workflow refuses upload on non-private repos and cleans plaintext SQL
  const backupWf = fs.readFileSync(path.join(root, '.github', 'workflows', 'd1-backup-and-health.yml'), 'utf8');
  assert.match(backupWf, /github\.event\.repository\.private/);
  assert.match(backupWf, /visibility === 'private'/);
  assert.match(backupWf, /if:\s*always\(\)/);
  assert.match(backupWf, /rm -f out-backup\/\*\.sql/);

  // 2. LICENSE reflects contributor-retained copyright (informal community not falsely named sole legal owner)
  const lic = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  const tplLic = fs.readFileSync(path.join(root, 'templates', 'project-repo', 'LICENSE'), 'utf8');
  assert.match(lic, /Copyright \(c\) 2026 PROJECT: UNBOUND contributors/);
  assert.equal(lic.trim(), tplLic.trim());

  // 3. Local router fails closed (uploads disabled unless explicitly set to 'true')
  const routerSrc = fs.readFileSync(path.join(root, 'src', 'api', 'router.js'), 'utf8');
  assert.ok(!routerSrc.includes("config.UPLOADS_ENABLED ?? 'true'"), 'uploads must fail closed');

  // 4. Every WebP file in public/assets matches its exact SHA-256 in PROVENANCE.md
  const prov = fs.readFileSync(path.join(root, 'public', 'assets', 'PROVENANCE.md'), 'utf8');
  for (const f of fs.readdirSync(path.join(root, 'public', 'assets')).filter((x) => x.endsWith('.webp'))) {
    const hash = createHash('sha256').update(fs.readFileSync(path.join(root, 'public', 'assets', f))).digest('hex').toUpperCase();
    assert.ok(prov.includes(f), `PROVENANCE.md missing ${f}`);
    assert.ok(prov.includes(hash), `PROVENANCE.md SHA-256 mismatch for ${f}`);
  }
});
