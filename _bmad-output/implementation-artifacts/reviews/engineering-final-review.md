# Engineering / Security Final Review — Round 2

- Review date: 2026-08-05 (Asia/Shanghai)
- Scope: latest `treehole-app` working tree
- Method: source review plus isolated PostgreSQL 16, HTTP, concurrency, clock, idempotency, and authorization probes
- Decision: **GO**
- Residual gate findings: **0 Critical, 0 High, 4 Medium, 1 Low**

## Executive decision

The latest implementation closes all previously reproduced Critical and High defects. In particular, the last-slot race now produces one committed invitation/charge and one stable `409 POST_FULL`; a 25-hour-old invitation becomes `expired`, refunds once, and cannot create a conversation; the real HTTP API rejects product access before the current agreement is accepted; and capacity-sensitive target reads/creation reconcile the target post inside their UnitOfWork.

The final fresh-database regression placed 51 earlier due invitations ahead of the target's due invitation. Target reconciliation expired/refunded the target row locally, admitted the replacement invitation, and left exactly one active reservation. With no residual Critical/High finding, the controlled prototype engineering/security gate is **GO**. Medium/Low items remain tracked as pre-public-deployment debt.

## Critical / High closure matrix

| Round-1 finding | Round-2 status | Evidence |
| --- | --- | --- |
| C-1 Last-slot concurrency oversubscribes capacity | **Closed** | Fresh PostgreSQL race: 1 fulfilled, 1 `POST_FULL`, 1 active invitation, exactly one charge. `response_status` rows were `201` and `409`. |
| H-1 Expired invitation can be accepted / target reconciliation can be starved | **Closed** | 25-hour transition returned `409 INVITATION_EXPIRED`, refunded, and created no conversation. A separate 51-row backlog regression proved target-local expiry/refund and replacement success. |
| H-2 Agreement can be bypassed at API boundary | **Closed** | Real HTTP request before acceptance returned `428 AGREEMENT_REQUIRED`; after accepting current version the same protected route returned 200. |
| H-3 Runtime exposes fixed secrets outside loopback | **Closed for controlled local runtime** | Server now binds configured host, default `127.0.0.1`; `start.sh` defaults to loopback and generates a random secret; Compose publishes PostgreSQL as `127.0.0.1:5432`. |
| H-4 Idempotency lacks 201/409 persistence and replay | **Closed; cleanup tracked separately as Medium** | Successful publish/invitation results store 201; domain conflicts are isolated by a SAVEPOINT, then store and replay 409; different payload reuse returns `IDEMPOTENCY_CONFLICT`; integration probes verified result rows. |

## Final High closure

### H-1 — Target-post expiry reconciliation: closed

- Location: `server/src/services/index.js:62-74,135-139,155-168`
- Contract: Story 3.1; Story 3.2; Story 3.3; AD-18
- Implementation evidence: `reconcileTargetPost` joins the caller's UnitOfWork, enumerates only the target's due invitations, locks all involved users in deterministic order, locks the post anchor, then locks/transitions each due invitation and appends its unique refund before capacity is counted.
- Verification: on a fresh PostgreSQL 16 database, 51 unrelated earlier due invitations did not starve the target row. The old target invitation became `expired`, the replacement returned `pending`, and the target retained exactly one active `pending|accepted` invitation.
- Result: the previously residual High is closed.

## Residual Medium

### M-1 — The maintenance worker still does not claim a bounded `SKIP LOCKED` batch

- Location: `server/src/services/index.js:201`, `server/src/db/expire.js:12-17`
- Evidence: the worker first selects IDs without a transaction or `SKIP LOCKED`, then processes them one at a time. Concurrent workers can select the same head rows; one worker may process/lock them while the other returns fewer than 50 and exits although later due rows exist.
- Required fix: use a real bounded claim protocol with `FOR UPDATE SKIP LOCKED`, retaining per-item atomic state/refund behavior and repeat-until-empty semantics.

### M-2 — 24-hour idempotency cleanup is per reused key, not a table lifecycle

- Location: `server/src/services/index.js:19-42`
- Evidence: deletion filters by the current `actor_id + operation + key`. A synthetic row older than 25 hours remained after another command/key completed successfully.
- Consequence: replay expiry works for a reused key, but one-shot keys accumulate indefinitely and the documented 24-hour cleanup policy is not actually enforced.
- Required fix: add a bounded cleanup job or opportunistic indexed sweep for all expired keys. Preserve domain uniqueness and keep cleanup out of latency-sensitive row-lock ordering where practical.

### M-3 — Cursor and list contracts remain incomplete outside seeded discovery

- Location: `server/src/services/index.js:153,185-186,237`, `server/src/utils/contracts.js:27-31`
- Evidence: random discovery is now seeded and exclusive, but invitations and conversations remain unbounded with `next_cursor:null`; message and ledger cursors are JSON-decoded without validating required `at`/`id` fields before PostgreSQL.
- Consequence: malformed cursors can still become server errors, and high-activity accounts can return unbounded invitation/conversation responses.
- Required fix: validate every decoded cursor schema and add exclusive pagination for invitation/conversation lists.

### M-4 — One-click secret generation invalidates sessions on every server restart

- Location: `start.sh:22-29`
- Evidence: when `JWT_SECRET` is not supplied, each `./start.sh` invocation generates a new secret while the runtime session epoch remains unchanged.
- Consequence: tokens that should remain valid across an ordinary process restart are rejected, weakening deterministic session restoration. This is safer than the former repository-known secret but should be explicit and stable for a controlled installation.
- Required fix: generate a loopback-only secret once into a gitignored local environment file with restrictive permissions, or clearly document restart invalidation as a deliberate demo constraint.

## Residual Low

### L-1 — Moderate transitive Expo tooling advisories remain tracked

- Location: `package-lock.json`
- Evidence from round 1: official-registry audit reported 10 moderate advisories through Expo tooling's `xcode -> uuid <11.1.1` chain. The available forced resolution would be a breaking Expo downgrade and was not applied.
- Action: resolve through a compatible Expo/tooling update; do not use `npm audit fix --force` blindly.

## Focused verification results

### Required re-runs

| Probe | Result |
| --- | --- |
| Last-slot race, two inviters, one slot | **PASS** — 1 success, 1 `409 POST_FULL`, active count 1 |
| Accept invitation after 25 hours | **PASS** — `409 INVITATION_EXPIRED`, expired/refunded, 0 conversations |
| Protected route before agreement | **PASS** — real HTTP `428 AGREEMENT_REQUIRED` |
| Same route after current agreement | **PASS** — HTTP 200 |
| Idempotent success status persistence | **PASS** — create commands store `201` |
| Idempotent domain-conflict persistence/replay | **PASS** — SAVEPOINT rolls back the failed command statement, then `409` body/status is stored and replayed |
| Same key, different payload | **PASS** — `409 IDEMPOTENCY_CONFLICT` |
| 24-hour cleanup for unrelated stale keys | **FAIL policy** — stale row remained |
| Loopback API/DB defaults | **PASS** — API host and Compose port default to `127.0.0.1` |
| Operation limiter across changing resource IDs | **PASS** — third message operation returned 429 in unit probe |
| Unauthorized block by conversation target | **PASS** — 404, zero block side effects |
| Authorized block target and filtering | **PASS** — invitation hidden; historical conversation permanently read-only |
| Target-post expiry behind 51 unrelated due rows | **PASS** — old target expired/refunded, replacement succeeded, active count 1 |

### Automated suites

| Check | Result |
| --- | --- |
| Fresh PostgreSQL 16 migration | PASS through `004_report_reason_codes.sql` |
| `TEST_DATABASE_URL=... npm run test:server` | PASS — 19 tests, 0 skipped |
| `npm test -- --watch=false` | PASS — 9 suites, 27 tests |
| `npm run check:expo` | PASS — 20/20 checks |

The server test command now fails rather than silently skipping when `TEST_DATABASE_URL` is missing, which closes the prior false-green test gate. Temporary review databases were removed after verification.

## Security observations confirmed closed

- Post, invitation, and conversation DTOs no longer expose stable other-party user IDs.
- Post discovery and scoped post reads filter active blocks in both directions.
- Invitation lists suppress blocked relationships and `blocked` terminal rows.
- Conversation-target blocking resolves the other participant server-side through an authorized scoped repository read inside the idempotent UnitOfWork; same-key replay cannot retarget after the relationship changes.
- Unauthorized and missing block targets share the same 404 behavior.
- Historical blocked conversations remain visible only as permanently read-only, matching the existing consent/history contract; unblocking does not restore write access.
- Malformed and oversized JSON now return typed 400/413 envelopes.
- Readiness checks for presence of the required migration rather than exact latest-version equality.
- Rate-limit keys are operation-scoped rather than resource-path-scoped, and expired buckets are periodically swept.

## Final gate result

**GO** for the controlled prototype: all reproduced Critical/High findings are closed and the final PostgreSQL suite passes 19/19.

Before public deployment, complete or explicitly accept the remaining Medium work: the global `SKIP LOCKED` worker protocol, full 24-hour idempotency cleanup, remaining list/cursor pagination, and deterministic restart-secret handling.

No product source file was modified by this review.
