# Architecture Spine Final Gate Review v3 — treehole-app interaction redesign

## Gate decision

**GO.** The spine is now safe to hand to independent story builders: both v2 High findings are closed by enforceable rules and the capability map points to them; all four v2 Medium areas are materially addressed. No critical or high semantic divergence remains. One test-harness detail should be clarified in the engineering-baseline story, and one dependency paragraph slightly overstates what `engines` enforces, but neither changes production architecture or blocks story decomposition.

## Finding counts

- Critical: **0**
- High: **0**
- Medium: **1**
- Low: **1**

## Deterministic pass

`uv run .agents/skills/bmad-architecture/scripts/lint_spine.py --workspace _bmad-output/planning-artifacts/architecture/architecture-treehole-app-2026-08-04`

- Result: **pass**
- Findings: **0**

## v2 closure audit

| v2 finding | Status | Evidence |
|---|---|---|
| **High:** Daily coin refresh lacks timezone, formula and concurrency uniqueness | **Closed** | AD-20 fixes `Asia/Shanghai`, FREE/L1/L2 allowances, top-up formula, zero-event behavior, and unique `(user_id, daily_refresh, business_date)` replay under concurrency. |
| **High:** FR-22 rate limiting/content governance has no owner | **Closed** | AD-21 names `rateLimit` and `ContentGuard`, fixes key policy, proxy posture, 429 contract, content states and repository visibility; capability map now cites AD-21–AD-23. |
| **Medium:** Lock order and expiry UoW implicit | **Closed** | AD-22 fixes resource-class/ID lock order and retry behavior; AD-15 includes `InvitationExpiryService`; AD-18 fixes bounded `SKIP LOCKED`, per-item UoW and unique refund event. |
| **Medium:** Stack drift / weak version truth | **Closed materially** | Stack matches the current root lock (`Expo 57.0.10` and all listed JS packages); `.nvmrc` pins the reproducible Node baseline; lock authority and no-nested-lock convention are explicit. One wording issue remains Low. |
| **Medium:** Prototype operations incomplete | **Closed** | AD-22 defines startup order, health/readiness, signal shutdown, demo-only seed/reset guard and session-epoch invalidation; `compose.yaml` pins PostgreSQL 16 with health check. |
| **Medium:** Database test isolation unenforceable | **Closed materially** | AD-22 chooses serial DB integration tests plus rollback isolation. The exact connection/UoW injection handshake remains a Medium implementation clarification, below. |

## Critical findings

None.

## High findings

None.

## Medium findings

### 1. Rollback-isolated tests need the fixture connection bound to the command UnitOfWork

- **Location:** AD-12, AD-15, AD-22
- **Problem:** AD-22 says each fixture begins a transaction and rolls it back, while AD-15 says each command opens exactly one UnitOfWork. If the fixture transaction and command UnitOfWork acquire different pool clients, rollback will not isolate command writes; if both call `BEGIN` on one client without a test-aware adapter, they can conflict or nest incorrectly.
- **Impact:** Independent repository/service stories could implement incompatible test harnesses even though production transaction ownership is clear.
- **Disposition:** **Assign to the engineering-baseline story, not a gate blocker.** Define a test UnitOfWork factory bound to the fixture's single checked-out client; the fixture owns outer begin/rollback and command `withTransaction` joins that scope (or choose per-test schema/database instead). All stories import that one harness.

## Low findings

### 2. Package manifests do not enforce the exact Node baseline as stated

- **Location:** Stack paragraph; root and server `package.json`; `.nvmrc`
- **Problem:** The spine says “`.nvmrc` and both package manifests enforce the Node 22.13 baseline.” `.nvmrc` pins `22.13.1`, but both manifests currently declare `node: >=22.13`, which permits newer majors; the following sentence says CI runs the exact baseline and therefore carries the real enforcement.
- **Impact:** Documentation precision only; the intended reproducible CI baseline is clear.
- **Disposition:** **Autofix later.** Say `.nvmrc`/CI enforce the exact baseline and manifests enforce the minimum, or narrow `engines` if that is truly intended.

## Good-spine checklist verdict

| Check | Verdict | Judgment |
|---|---|---|
| Fixes real divergence points | strong | Session, routes, state, UI, transaction ownership, ledger truth, expiry, abuse/governance, migrations, DTOs, operations and tests are all represented. |
| AD Rules enforce their Prevents | adequate | Production rules are enforceable; only the test fixture/UoW join needs one harness-level clarification. |
| Deferred cannot cause lower-level divergence | strong | Provider/TLS, public moderation operations, commercial integrations, real-time delivery, scale and dark mode are correctly outside the controlled prototype with revisit gates. |
| Named technology verified-current | adequate | Exact installed package versions match the root lock; Node baseline is intentional and reproducible despite conservative patch choice. |
| Ratifies Brownfield codebase | strong | Root lock ownership, server dependency mirror, additive migration/cutover and existing Expo/Express/PostgreSQL stack are explicitly preserved or migrated. |
| Covers source capabilities | strong | FR-1–FR-22 map to effective ADs; the previous FR-18/FR-22 gaps are closed. |
| Preserves inherited invariants | strong | Secure session storage, UX route/state contracts, privacy, authorization and Brownfield no-destructive-cleanup constraints are preserved. |
| Owns or defers every dimension | strong | Operational/environmental envelope now includes local/demo/CI topology, startup, readiness, shutdown and reset controls; production provider choices remain honestly deferred. |

## Independent-builder handoff judgment

Independent stories can now cite stable owners rather than inventing them:

- Session/bootstrap → AD-1–AD-4
- Server layering and authorization → AD-6, AD-9, AD-15
- Post/invitation/coin consistency → AD-7, AD-15–AD-20, AD-22
- Safety/abuse/evidence → AD-14, AD-21, AD-23
- Reads/DTOs/navigation/UI → AD-2, AD-3, AD-5, AD-11, AD-19
- Migration/runtime/tests → AD-10, AD-12, AD-13, AD-22

The engineering-baseline story should implement the shared test UnitOfWork harness before parallel service stories begin; after that sequencing constraint, no unresolved architecture decision requires builders to choose incompatible designs.
