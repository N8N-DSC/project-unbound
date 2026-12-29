import fs from 'node:fs';
import path from 'node:path';
import { createGithubAppClient } from '../src/modules/github-app-client.js';

const root = path.resolve(import.meta.dirname, '..');
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const client = createGithubAppClient({
  appId: process.env.GITHUB_APP_ID,
  installationId: process.env.GITHUB_APP_INSTALLATION_ID,
  privateKeyPath: process.env.GITHUB_APP_PRIVATE_KEY_PATH,
  org: process.env.GITHUB_ORG || 'N8N-DSC',
});

// Read-only verification: never creates or modifies repositories.
const status = await client.verifyInstallation();
console.log(JSON.stringify(status, null, 2));
