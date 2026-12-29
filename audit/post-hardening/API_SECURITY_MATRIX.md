# API SECURITY MATRIX — PROJECT: UNBOUND

Complete endpoint-by-endpoint audit of `src/api/router.js`.

| Method & Route | Auth | Role / Membership Check | Rate Limit | Input / Mass-Assignment Notes | Known Gap / Finding |
|---|---|---|---|---|---|
| `GET /api/health` | Public | None | None | Read-only counts | Exposes contributor/DLQ counts publicly (low risk) |
| `GET /api/projects` | Public | None | None | Paginated, filtered | None |
| `GET /api/projects/:id` | Public | None | None | Slug regex in route | Exposes internal/proposed ADRs & full issue list publicly |
| `GET /api/projects/:id/export` | Optional | None | `exportLimit` (spoofable!) | Full-payload secret scan; anon does NOT write DB | Misses AWS/Slack/basic-auth URL secrets (**PH-06**); exposes `PROPOSED` ADRs (**PH-06**) |
| `POST /api/auth/register` | Public | Open | `authLimit` (spoofable!) | Explicit field pick; async `scrypt` | Email enum (`409`); no max password length (**PH-07**); no per-item cap on `interests`/`skills` |
| `POST /api/auth/login` | Public | Password | `authLimit` (spoofable!) | Async `scrypt` + timing-safe compare | Rate limit bypassed by spoofed `X-Forwarded-For` (**PH-03**) |
| `POST /api/auth/logout` | Bearer | Active user | None | Bumps `users.token_version` | Revokes ALL devices/sessions for user |
| `GET /api/me` | Bearer | Active user | None | Scoped to `user.id` | None |
| `POST /api/projects/:id/join` | Bearer | Blocked if `SUSPENDED`/`REVOKED` | None | Explicit `interests` array | No per-item length cap on `interests` |
| `POST /api/projects/:id/issues/overlaps` | Bearer | Any authed user | None | Read-only advisory check | Minor: non-member can query overlap hints |
| `POST /api/projects/:id/issues` | Bearer | `CONTRIBUTOR` + active membership | None | Explicit fields; module/ADR project-checked | None |
| `POST /api/issues/:id/claim` | Bearer | Active project membership | None | Atomic `BEGIN IMMEDIATE` + scoped unique index | None |
| `POST /api/issues/:id/release` | Bearer | Claim owner OR `hasRole(MODULE_COORDINATOR)` | None | Respects `expires_at` & non-`ACTIVE` membership | None |
| `POST /api/issues/:id/collaborators` | Bearer | Active project membership | None | `INSERT OR IGNORE` | None |
| `POST /api/projects/:id/adrs` | Bearer | `CONTRIBUTOR` + active membership | None | Explicit fields; `409` on dup `adrCode` | None |
| `POST /api/adrs/:id/approve` | Bearer | `PROJECT_LEAD` (non-author) | None | State + self-approval checked | None |
| `GET /api/projects/:id/contributions` | Public | None | None | Read-only public ledger | Exposes `user_id` internally (no email) |
| `POST /api/projects/:id/contributions` | Bearer | `CONTRIBUTOR`; other `userId` requires `PROJECT_LEAD` | None | Explicit allowlist | `evidenceUrl` allows `javascript:`; `coAuthors` accepts nested objects (**PH-07**) |
| `GET /api/projects/:id/uploads` | Bearer | Active project membership | None | Lists metadata only | None |
| `POST /api/projects/:id/uploads` | Bearer | Active project membership | None | Slug/MIME/magic-byte/JSON; DB-first write | `<script>` bypass >4 KB; EXIF kept; symlink `realpathSync` missing; no AV (**PH-04**) |
| `POST /api/disputes` | Bearer | Active project membership | None | Explicit fields | `contributionId` not checked to belong to `projectId` (**PH-07**) |
| `POST /api/disputes/:id/resolve` | Bearer | `ORG_ADMIN` (independent) | None | Blocks self-adjudication | Allows overwriting already-`RESOLVED` disputes (**PH-07**) |
| `POST /api/incidents` | Bearer | Project member if `projectId` set | None | Explicit fields | **Any authed user can open org-level `CRITICAL` incidents** by omitting `projectId` (**PH-07**) |
| `POST /api/incidents/:id/transition` | Bearer | `ORG_ADMIN` | None | Transition map + non-owner `verifiedBy` | None |
| `POST /api/webhooks/github` | HMAC | Signed secret (`503` if unset) | `webhookLimit` (spoofable!) | Verifies HMAC before DB insert; 2 MB cap | Accepts non-JSON garbage + unbounded `deliveryId`/`eventType` (**PH-07**) |
| `POST /api/ai/advise` | Bearer | Any authed user | None | Optional/fallback, no paid fallback | Mock-only (no live provider HTTP calls) |
| `GET /api/admin/audit` | Bearer | `ORG_ADMIN` | None | Paginated | Free-text secrets/emails may appear in rows (**PH-05**) |
| `POST /api/admin/jobs/run` | Bearer | `ORG_ADMIN` | None | Runs `drainOutbox` + `runJobBatch` | Marks unhandled jobs `SUCCEEDED` (**PH-02**) |
| `GET /api/admin/overview` | Bearer | `ORG_ADMIN` | None | Read-only summary | None |
| Static `/*` (`src/server.js`) | Public | None | None | CSP, `X-Frame-Options: DENY`, `Referrer-Policy` | `path.resolve` without `realpathSync` (**PH-04**) |

### Cross-Cutting Auth Notes
- **CSRF:** Bearer tokens stored in `sessionStorage` (no cookies) → immune to classic CSRF, but sensitive to any future XSS (mitigated by `script-src 'self'` and `esc()`).
- **HTTP method manipulation:** Unmatched methods fall through to JSON `404`.
- **Body limits:** `server.js` enforces 14 MB streaming cap globally before routing; per-route limits (`256 KB` JSON, `2 MB` webhook) run inside `router.js` *after* full buffer read.
