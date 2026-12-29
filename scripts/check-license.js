/**
 * Zero-dependency MIT licence, copyright notice, DCO v1.1 text, and
 * cross-repository metadata consistency verifier for PROJECT: UNBOUND.
 */
import fs from 'node:fs';
import path from 'node:path';

export const EXPECTED_SPDX = 'MIT';

const CANONICAL_MIT_BODY = [
  'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'of this software and associated documentation files (the "Software"), to deal',
  'in the Software without restriction, including without limitation the rights',
  'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
  'copies of the Software, and to permit persons to whom the Software is',
  'furnished to do so, subject to the following conditions:',
  '',
  'The above copyright notice and this permission notice shall be included in all',
  'copies or substantial portions of the Software.',
  '',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
  'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
  'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
  'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
  'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
  'SOFTWARE.',
].join('\n');

const CANONICAL_DCO_CLAUSES = [
  'Developer Certificate of Origin',
  'Version 1.1',
  'Copyright (C) 2004, 2006 The Linux Foundation and its contributors.',
  'Everyone is permitted to copy and distribute verbatim copies of this license document, but changing it is not allowed.',
  "Developer's Certificate of Origin 1.1",
  'By making a contribution to this project, I certify that:',
  '(a) The contribution was created in whole or in part by me and I have the right to submit it under the open source license indicated in the file; or',
  '(b) The contribution is based upon previous work that, to the best of my knowledge, is covered under an appropriate open source license and I have the right under that license to submit that work with modifications, whether created in whole or in part by me, under the same open source license (unless I am permitted to submit under a different license), as indicated in the file; or',
  '(c) The contribution was provided directly to me by some other person who certified (a), (b) or (c) and I have not modified it.',
  '(d) I understand and agree that this project and the contribution are public and that a record of the contribution (including all personal information I submit with it, including my sign-off) is maintained indefinitely and may be redistributed consistent with this project or the open source license(s) involved.',
];

const COPYRIGHT_RE = /^Copyright \(c\) (\d{4}(?:-\d{4})?) (.+)$/m;
const PLACEHOLDER_HOLDER_RE = /\b(?:your name|fullname|author name|todo|tbd|placeholder|example)\b|\[.*\]|<.*>/i;

const normWs = (text) => String(text ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
const flatWs = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

export function validateMitText(text, label = 'LICENSE') {
  const errors = [];
  const raw = String(text ?? '').replace(/\r\n/g, '\n');
  if (!raw.trim()) return [`${label}: file is empty.`];
  if (!/^MIT License\b/.test(raw.trim())) errors.push(`${label}: missing "MIT License" header.`);

  const copyrightMatch = raw.match(COPYRIGHT_RE);
  if (!copyrightMatch) {
    errors.push(`${label}: missing copyright notice ("Copyright (c) YYYY Holder").`);
  } else {
    const holder = copyrightMatch[2].trim();
    if (!holder || PLACEHOLDER_HOLDER_RE.test(holder)) {
      errors.push(`${label}: copyright holder looks blank or placeholder ("${holder}").`);
    }
  }

  // Compare licence grant & warranty paragraphs word-for-word (whitespace normalized).
  const bodyIdx = raw.indexOf('Permission is hereby granted');
  if (bodyIdx < 0) {
    errors.push(`${label}: standard MIT permission clause missing.`);
  } else {
    const actualBody = normWs(raw.slice(bodyIdx));
    const expectedBody = normWs(CANONICAL_MIT_BODY);
    if (actualBody !== expectedBody) {
      errors.push(`${label}: MIT licence body differs from canonical unmodified MIT text.`);
    }
  }
  return errors;
}

export function validateDcoText(text, label = 'DCO') {
  const errors = [];
  const flat = flatWs(text);
  if (!flat) return [`${label}: file is empty.`];
  for (const clause of CANONICAL_DCO_CLAUSES) {
    if (!flat.includes(clause)) {
      errors.push(`${label}: missing or modified canonical DCO v1.1 text near "${clause.slice(0, 48)}..."`);
    }
  }
  return errors;
}

export function verifyRepositoryLicensing(root) {
  const errors = [];
  const warnings = [];

  const readOpt = (rel) => {
    const abs = path.join(root, rel);
    return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  };

  // 1. Root LICENSE
  const license = readOpt('LICENSE');
  if (license === null) errors.push('LICENSE: missing at repository root.');
  else errors.push(...validateMitText(license, 'LICENSE'));

  // 2. Root DCO
  const dco = readOpt('DCO');
  if (dco === null) errors.push('DCO: missing at repository root.');
  else errors.push(...validateDcoText(dco, 'DCO'));

  // 3. package.json SPDX consistency + zero-dependency check
  const pkgRaw = readOpt('package.json');
  if (pkgRaw === null) {
    errors.push('package.json: missing.');
  } else {
    const pkg = JSON.parse(pkgRaw);
    if (pkg.license !== EXPECTED_SPDX) {
      errors.push(`package.json: "license" must be "${EXPECTED_SPDX}", got "${pkg.license ?? ''}".`);
    }
    const runtimeDeps = Object.keys(pkg.dependencies ?? {});
    if (runtimeDeps.length > 0) {
      warnings.push(`package.json: runtime dependencies present (${runtimeDeps.join(', ')}) — audit third-party licences.`);
    }
  }

  // 4. Template LICENSE, DCO, README, CONTRIBUTING
  const tplLicense = readOpt('templates/project-repo/LICENSE');
  if (tplLicense === null) errors.push('templates/project-repo/LICENSE: missing.');
  else errors.push(...validateMitText(tplLicense, 'templates/project-repo/LICENSE'));

  const tplDco = readOpt('templates/project-repo/DCO');
  if (tplDco === null) errors.push('templates/project-repo/DCO: missing.');
  else errors.push(...validateDcoText(tplDco, 'templates/project-repo/DCO'));

  const tplReadme = readOpt('templates/project-repo/README.md');
  if (tplReadme === null || !/\bMIT\b/.test(tplReadme)) {
    errors.push('templates/project-repo/README.md: must reference MIT licence.');
  }
  const tplContrib = readOpt('templates/project-repo/CONTRIBUTING.md');
  if (tplContrib === null || !/\bMIT\b/.test(tplContrib) || !/Signed-off-by|git commit -s/i.test(tplContrib)) {
    errors.push('templates/project-repo/CONTRIBUTING.md: must reference MIT licence and DCO sign-off.');
  }

  // 5. Root README & CONTRIBUTING consistency
  const readme = readOpt('README.md');
  if (readme === null || !/\bMIT\b/.test(readme) || !/\bDCO\b/.test(readme)) {
    errors.push('README.md: must reference both MIT licence and DCO.');
  }
  const contrib = readOpt('CONTRIBUTING.md');
  if (contrib === null || !/\bMIT\b/.test(contrib) || !/git commit -s/.test(contrib) || !/developercertificate\.org/.test(contrib)) {
    errors.push('CONTRIBUTING.md: must reference MIT, git commit -s, and developercertificate.org.');
  }

  // 6. Required licensing / DCO / IP docs
  for (const doc of [
    'docs/LICENSING_AND_COPYRIGHT.md',
    'docs/DCO_CONTRIBUTION_PROCESS.md',
    'docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md',
  ]) {
    if (readOpt(doc) === null) errors.push(`${doc}: missing.`);
  }

  // 7. Generated catalogue metadata consistency
  const catRaw = readOpt('catalogue/projects.json');
  if (catRaw === null) {
    errors.push('catalogue/projects.json: missing.');
  } else {
    const cat = JSON.parse(catRaw);
    if (cat.license !== EXPECTED_SPDX) {
      errors.push(`catalogue/projects.json: "license" must be "${EXPECTED_SPDX}", got "${cat.license ?? ''}".`);
    }
  }
  const detailRaw = readOpt('public/data/projects-detail.json');
  if (detailRaw === null) {
    errors.push('public/data/projects-detail.json: missing.');
  } else {
    const detail = JSON.parse(detailRaw);
    if (detail.license !== EXPECTED_SPDX) {
      errors.push(`public/data/projects-detail.json: "license" must be "${EXPECTED_SPDX}", got "${detail.license ?? ''}".`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

if (import.meta.url.endsWith(process.argv[1]?.replaceAll('\\', '/') ?? '__none__') || process.argv[1]?.endsWith('check-license.js')) {
  const root = path.resolve(import.meta.dirname, '..');
  const res = verifyRepositoryLicensing(root);
  for (const w of res.warnings) console.warn(`WARN: ${w}`);
  if (!res.valid) {
    console.error('Licence & DCO verification FAILED:\n' + res.errors.map((e) => ` - ${e}`).join('\n'));
    process.exit(1);
  }
  console.log('Licence & DCO verification PASSED: MIT text, copyright notice, DCO v1.1, package.json, templates, docs, and generated catalogues consistent.');
}
