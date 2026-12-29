/**
 * Zero-dependency Developer Certificate of Origin (DCO) v1.1 commit verifier.
 * Checks every commit in a range for a valid `Signed-off-by: Name <email>`
 * trailer matching the commit author identity. Never modifies history and
 * never fabricates sign-offs.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const TRAILER_LINE_RE = /^Signed-off-by:\s*(.*)$/i;
const STRICT_SIGNOFF_RE = /^([^<>\r\n]+?)\s*<([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)>$/;
const PLACEHOLDER_RE = /^(?:your name|contributor name|name|first last|full name|john doe|jane doe)$/i;
const PLACEHOLDER_EMAIL_RE = /^(?:you@example\.com|your\.?email@example\.com|email@example\.com|contributor@example\.com|name@example\.com)$/i;

/** Strip ASCII control chars so commit subjects/names cannot inject ANSI/log sequences. */
export function safeLogText(value, maxLen = 120) {
  return String(value ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Parses all `Signed-off-by:` lines from a commit message body.
 * Returns { validTrailers, malformedLines, duplicateTrailers }.
 */
export function parseSignedOffBy(message) {
  const lines = String(message ?? '').replace(/\r\n/g, '\n').split('\n');
  const validTrailers = [];
  const malformedLines = [];
  const seen = new Set();
  const duplicateTrailers = [];

  for (const line of lines) {
    const m = line.match(TRAILER_LINE_RE);
    if (!m) continue;
    const rawVal = m[1].trim();
    const sm = rawVal.match(STRICT_SIGNOFF_RE);
    if (!sm) {
      malformedLines.push(safeLogText(line));
      continue;
    }
    const name = sm[1].trim();
    const email = sm[2].trim().toLowerCase();
    if (!name || PLACEHOLDER_RE.test(name) || PLACEHOLDER_EMAIL_RE.test(email)) {
      malformedLines.push(safeLogText(line));
      continue;
    }
    const key = `${name.toLowerCase()} <${email}>`;
    if (seen.has(key)) duplicateTrailers.push(key);
    else seen.add(key);
    validTrailers.push({ name, email, raw: `${name} <${email}>` });
  }

  return { validTrailers, malformedLines, duplicateTrailers };
}

/**
 * Validates a single commit object:
 * { sha, authorName, authorEmail, subject, message, parentCount }
 */
export function validateCommitDco(commit, { ignoreMerges = false } = {}) {
  const sha = safeLogText(commit.sha, 40);
  const shortSha = sha.slice(0, 8) || 'unknown';
  const subject = safeLogText(commit.subject || String(commit.message ?? '').split('\n')[0], 80);
  const authorName = String(commit.authorName ?? '').trim();
  const authorEmail = String(commit.authorEmail ?? '').trim().toLowerCase();

  if (ignoreMerges && Number(commit.parentCount ?? 0) > 1) {
    return { sha, shortSha, subject, status: 'SKIPPED_MERGE', ok: true, reasons: [] };
  }

  const { validTrailers, malformedLines, duplicateTrailers } = parseSignedOffBy(commit.message);
  const reasons = [];

  if (malformedLines.length > 0) {
    reasons.push(`Malformed Signed-off-by trailer(s): ${malformedLines.join('; ')}`);
  }
  if (duplicateTrailers.length > 0) {
    reasons.push(`Duplicate Signed-off-by trailer(s): ${duplicateTrailers.join('; ')}`);
  }
  if (validTrailers.length === 0) {
    if (malformedLines.length === 0) {
      reasons.push('Missing Signed-off-by trailer (required under DCO v1.1).');
    }
  } else {
    const authorMatch = validTrailers.some(
      (t) => t.name.toLowerCase() === authorName.toLowerCase() && t.email === authorEmail,
    );
    if (!authorMatch) {
      reasons.push(
        `Signed-off-by identity does not match commit author (${safeLogText(authorName)} <${safeLogText(authorEmail)}>).`,
      );
    }
  }

  return {
    sha,
    shortSha,
    subject,
    author: `${safeLogText(authorName)} <${safeLogText(authorEmail)}>`,
    signoffs: validTrailers.map((t) => safeLogText(t.raw)),
    status: reasons.length === 0 ? 'PASS' : 'FAIL',
    ok: reasons.length === 0,
    reasons,
  };
}

export function validateCommitsDco(commits, opts = {}) {
  const results = commits.map((c) => validateCommitDco(c, opts));
  const failed = results.filter((r) => !r.ok);
  const passed = results.filter((r) => r.ok && r.status === 'PASS');
  const skipped = results.filter((r) => r.status === 'SKIPPED_MERGE');
  return {
    ok: failed.length === 0,
    total: results.length,
    passed: passed.length,
    skipped: skipped.length,
    failedCount: failed.length,
    results,
    failed,
  };
}

function readGitCommits(range) {
  // Record separator avoids colliding with commit message bodies.
  const SEP = '\x1e';
  const FLD = '\x1f';
  const format = `%H${FLD}%P${FLD}%an${FLD}%ae${FLD}%s${FLD}%B${SEP}`;
  const out = execFileSync('git', ['log', '--reverse', `--format=${format}`, range], {
    encoding: 'utf8',
    maxBuffer: 20_000_000,
  });
  return out
    .split(SEP)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [sha, parents, authorName, authorEmail, subject, message] = chunk.split(FLD);
      const parentCount = (parents ?? '').trim() ? (parents ?? '').trim().split(/\s+/).length : 0;
      return { sha, parentCount, authorName, authorEmail, subject, message };
    });
}

export function formatDcoReport(summary) {
  const lines = [];
  if (summary.ok) {
    lines.push(`DCO v1.1 check PASSED: ${summary.passed} commit(s) signed off, ${summary.skipped} merge(s) skipped.`);
    return lines.join('\n');
  }
  lines.push(`DCO v1.1 check FAILED: ${summary.failedCount} of ${summary.total} commit(s) failed.`);
  lines.push('');
  for (const f of summary.failed) {
    lines.push(`- Commit ${f.shortSha} ("${f.subject}") by ${f.author}`);
    for (const r of f.reasons) lines.push(`    Reason: ${r}`);
  }
  lines.push('');
  lines.push('How to fix (read DCO v1.1 first: https://developercertificate.org/ and ./DCO):');
  lines.push('  Latest commit only:');
  lines.push('    git commit --amend -s --no-edit');
  lines.push('    git push --force-with-lease');
  lines.push('  Multiple commits in your PR branch:');
  lines.push('    git rebase --signoff origin/main');
  lines.push('    git push --force-with-lease');
  lines.push('  Note: Never rewrite shared branches (like main) without maintainer coordination.');
  lines.push('  Note: Ensure your git user.name and user.email match the Signed-off-by line.');
  return lines.join('\n');
}

if (import.meta.url.endsWith(process.argv[1]?.replaceAll('\\', '/') ?? '__none__') || process.argv[1]?.endsWith('verify-dco.js')) {
  const args = process.argv.slice(2);
  const ignoreMerges = args.includes('--ignore-merges');
  const rangeIdx = args.indexOf('--range');
  const range = rangeIdx >= 0 ? args[rangeIdx + 1] : null;
  if (!range || !/^[A-Za-z0-9._\-/^~]+\.\.[A-Za-z0-9._\-/^~]+$/.test(range)) {
    console.error('Usage: node scripts/verify-dco.js --range <base>..<head> [--ignore-merges]');
    process.exit(2);
  }
  const commits = readGitCommits(range);
  const summary = validateCommitsDco(commits, { ignoreMerges });
  const report = formatDcoReport(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### DCO v1.1 Verification\n\n\`\`\`text\n${report}\n\`\`\`\n`, 'utf8');
  }
  if (!summary.ok) {
    console.error(report);
    process.exit(1);
  }
  console.log(report);
}
