import path from 'node:path';
import { openSqliteDb } from '../../src/core/db.js';
import { provisionRepositorySaga } from '../../src/modules/github.js';
import { checkSqlRateLimit } from '../../src/api/router.js';

const [mode, dbPath, arg1, arg2, arg3] = process.argv.slice(2);
const db = openSqliteDb(dbPath);
try {
  if (mode === 'provision') {
    const workerTag = arg2;
    const client = {
      async createRepoFromTemplate() {
        await new Promise((r) => setTimeout(r, 200));
        console.log(JSON.stringify({ event: 'CREATE_REPO_CALLED', workerTag }));
        return { id: `gh_${workerTag}` };
      },
      async applyRulesetAndCodeowners() {
        await new Promise((r) => setTimeout(r, 50));
      },
      async getRepo() {
        return { id: 1, rulesActive: true, defaultBranch: 'main' };
      },
    };
    const res = await provisionRepositorySaga(db, {
      projectId: arg1,
      repoFullName: `N8N-DSC/${arg1}`,
      actorId: workerTag,
      leaseOwner: workerTag,
      githubClient: client,
    });
    console.log(JSON.stringify({ ok: true, workerTag, idempotentHit: res.idempotentHit, extId: res.integration.external_id }));
  } else if (mode === 'ratelimit') {
    const res = checkSqlRateLimit(db, { key: arg1, windowMs: 60_000, max: Number(arg2) });
    console.log(JSON.stringify({ ok: true, tag: arg3, res }));
  }
} catch (err) {
  console.log(JSON.stringify({ ok: false, code: err.code ?? err.name, status: err.status ?? null }));
} finally {
  db.close();
}
