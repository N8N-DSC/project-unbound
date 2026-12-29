import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = 'C:/Users/Mrityunjai/.gemini/antigravity/scratch/project-unbound';
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { openSqliteDb } = await imp('src/core/db.js');
const { syncRegistryToDb } = await imp('src/core/registry.js');
const { claimIssue } = await imp('src/modules/collaboration.js');
const { provisionRepositorySaga, ingestGithubWebhook, syncPullRequestProjection } = await imp('src/modules/github.js');
const { leaseNextJob, completeJob } = await imp('src/modules/orchestration.js');

const [mode, dbPath, arg1, arg2] = process.argv.slice(2);
const db = openSqliteDb(dbPath);
try {
  if (mode === 'claim') {
    const res = claimIssue(db, { issueId: arg1, userId: arg2 });
    console.log(JSON.stringify({ ok: true, claimId: res.claim.id, userId: arg2 }));
  } else if (mode === 'provision') {
    const workerTag = arg2;
    const fakeGithub = {
      async createRepoFromTemplate({ repoFullName }) {
        // Artificial network latency widens race window between OS processes.
        await new Promise((r) => setTimeout(r, 250));
        console.log(JSON.stringify({ event: 'CREATE_REPO_CALLED', workerTag, repoFullName }));
        return { id: `gh_${workerTag}_${Date.now()}` };
      },
      async applyRulesetAndCodeowners() {
        await new Promise((r) => setTimeout(r, 100));
      },
      async getRepo() {
        return { id: 1, rulesActive: true, defaultBranch: 'main' };
      },
    };
    const res = await provisionRepositorySaga(db, {
      projectId: arg1,
      repoFullName: `N8N-DSC/${arg1}`,
      actorId: workerTag,
      githubClient: fakeGithub,
    });
    console.log(JSON.stringify({ ok: true, workerTag, idempotentHit: res.idempotentHit, extId: res.integration.external_id }));
  } else if (mode === 'lease') {
    const job = leaseNextJob(db, arg1, Number(arg2 ?? 30000));
    console.log(JSON.stringify({ ok: true, worker: arg1, jobId: job?.id ?? null, attempts: job?.attempts ?? null, attemptId: job?.attemptId ?? null }));
  } else if (mode === 'complete') {
    const res = completeJob(db, { jobId: arg1, workerId: arg2 });
    console.log(JSON.stringify({ ok: true, res }));
  } else if (mode === 'webhook') {
    const payload = JSON.parse(arg1);
    const res = ingestGithubWebhook(db, payload);
    console.log(JSON.stringify({ ok: true, res }));
  } else if (mode === 'sync_registry') {
    const res = syncRegistryToDb(db, path.join(ROOT, 'registry', 'projects.json'), ROOT);
    console.log(JSON.stringify({ ok: true, res }));
  } else if (mode === 'sync_pr') {
    const res = syncPullRequestProjection(db, JSON.parse(arg1));
    console.log(JSON.stringify({ ok: true, updated: res.updated, reason: res.reason ?? null, version: res.pullRequest.last_synced_version }));
  }
} catch (err) {
  console.log(JSON.stringify({ ok: false, code: err.code ?? err.name, status: err.status ?? null, message: err.message }));
} finally {
  db.close();
}
