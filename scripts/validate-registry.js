import path from 'node:path';
import { loadRegistry, validateRegistry } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const { data, hash } = loadRegistry(path.join(root, 'registry', 'projects.json'));
const res = validateRegistry(data);
if (!res.valid) {
  console.error('Registry validation FAILED:', res.errors);
  process.exit(1);
}
console.log(`Registry valid: ${data.projects.length} projects (v${data.registry_version}, sha256:${hash.slice(0, 12)})`);
