# Architecture Spine Rubric Review v2 — treehole-app interaction redesign

## Gate decision

**HOLD.** The revised spine is materially stronger: secure token storage, authorization ownership, invitation expiry, additive Brownfield migration, command/UoW ownership, ledger truth and idempotency are now explicit enough for most vertical slices. It is not yet safe for fully independent story builders because FR-18's daily refresh invariant remains unenforceable under concurrency and FR-22 is still mapped without any rate-limit/content-governance architecture.

## Finding counts

- Critical: **0**
- High: **2**
- Medium: **4**
- Low: **0**

## Deterministic pass

`uv run .agents/skills/bmad-architecture/scripts/lint_spine.py --workspace _bmad-output/planning-artifacts/architecture/architecture-treehole-app-2026-08-04`

- Result: **pass**
- Findings: **0**

## Previous high findings closure

| Previous high | Status | Evidence |
|---|---|---|
| Secure session token weakened to AsyncStorage | **Closed** | AD-1 selects SecureStore on native and a Web session adapter; AD-4 explicitly excludes token from AsyncStorage. SecureStore is now installed and locked. |
| AD-6 / AD-9 authorization-owner conflict | **Closed** | AD-6 limits routes to identity authentication and syntax validation; AD-9 assigns scoped reads and locked-row command authorization to services/repositories. |
| Invitation expiry has no owner | **Closed for prototype** | AD-18 names `InvitationExpiryService`, injects the clock, guarantees lazy reconciliation on relevant reads, and exposes one maintenance command. Production scheduling remains correctly gated. |
| Coin integrity missing publish and daily refresh rules | **Partially closed** | AD-15–AD-17 close publish/extra-slot charge and generic ledger/idempotency ownership. Daily refresh still lacks a business-day uniqueness invariant and balance formula. |
| Brownfield non-destructive cutover absent | **Closed** | AD-10 requires additive v2 schema, backfill, invariant verification, legacy retention and explicit later cleanup migration. |
| FR-22 rate limiting/content governance absent | **Open** | Capability map still cites AD-3/5/8/9/14, none of which owns rate-limit buckets or governance-state enforcement. |

## Critical findings

None.

## High findings

### 1. Daily coin refresh is still not concurrency-safe by architecture

- **Location:** AD-15 `CoinRefreshService`; AD-16 ledger truth; AD-17 request idempotency; Capability Map “Profile and coins”; PRD FR-18
- **Problem:** AD-17 prevents replay of the same `Idempotency-Key`, but two tabs/devices can legitimately send different keys on the same business day. Nothing defines the business timezone, a unique `(user_id, grant_type, business_day)` ledger key, or whether refresh adds a daily amount versus tops the balance up to an entitlement. `SUM(coin_ledger.amount)` alone cannot make “same day only once” true.
- **Downstream divergence:** One story may grant `+3`, another may top up to `3`, and concurrent requests can both insert ledger rows. Profile display and backend refresh tests will disagree while each implementation appears to follow the spine.
- **Required disposition:** **Autofix before GO.** Add an AD or extend AD-16: define the prototype business timezone; define refresh formula; derive a canonical business date on the server; enforce a unique ledger source key such as `(user_id, 'daily_refresh', business_date)`; make the command return the existing result on uniqueness conflict.

### 2. FR-22 safety capability remains only a traceability label

- **Location:** Capability Map “Safety and consistency (FR-20–FR-22)”; AD-3, AD-5, AD-8, AD-9, AD-14; Structural Seed `middleware/`; PRD FR-22
- **Problem:** FR-22 requires rate limits on login, posting, invitation/fishing, messages and reports, plus publishing guidance, governance states and safe read-path enforcement. No Rule owns limiter policy/keying, trusted proxy/IP handling, stable throttling errors, content-guard placement, or visibility of governed/downranked/removed content. AD-14 only controls diagnostic privacy and report snapshots.
- **Downstream divergence:** Each route story can choose a different limiter or omit it; content creation can assign incompatible status values; discovery/message reads can leak content another story considers removed.
- **Required disposition:** **Autofix before GO.** Add a prototype abuse/governance AD that names one middleware/service owner, stable operation buckets and actor/IP key policy, shared 429/domain error mapping, server-side content state enum, and repository read filters. Distributed limiter storage and moderation-provider selection may remain Deferred for public deployment.

## Medium findings

### 3. Lock ordering and expiry UnitOfWork participation remain implicit

- **Location:** AD-7, AD-15, AD-18
- **Problem:** Commands lock user/post/invitation rows but no deterministic order is stated. `InvitationExpiryService` is not included in AD-15's canonical command list, and AD-18 does not explicitly say each expiration batch uses the same UnitOfWork/refund/slot rules as AD-7. Block, invite and expiry transactions can deadlock or implement different atomic scopes.
- **Disposition:** **Autofix.** State one lock order and add expiry to canonical command ownership; require each expired invitation transition plus refund to commit in one UoW with skip-locked/bounded batching if batching is used.

### 4. The Stack table has already drifted from its declared lock authority

- **Location:** Stack and following dependency-lock paragraph; current root `package-lock.json`
- **Problem:** The spine lists Expo SDK `57.0.9`, while the root lock now installs `57.0.10`; the same paragraph says the root lock is sole install authority. Node `22.13.1` now genuinely exists in `.nvmrc`/engines, but it is an old v22 patch rather than the currently patched v22 baseline.
- **Disposition:** **Autofix.** Re-distill exact locked Expo version and either intentionally retain the verified Node patch with a recorded reason or update to a current supported patch after Expo verification.

### 5. Controlled-prototype operational lifecycle is still incomplete

- **Location:** AD-10, AD-13, deployment diagram, Deferred
- **Problem:** Database source and migration ownership are clear, but migration-before-start sequencing, health/readiness, graceful pool shutdown, and authorization of destructive `reset/seed` commands are not fixed. These are local/demo operational invariants, not production-provider choices.
- **Disposition:** **Autofix or explicitly defer with revisit condition.** A compact environment/startup rule is sufficient; managed hosting and TLS can remain Deferred.

### 6. Database-test isolation is still not enforceable

- **Location:** AD-12
- **Problem:** “isolated database data” does not choose per-test transaction rollback, per-worker schema/database, or serial integration execution. Independent repository stories can create suites that pass alone and collide together.
- **Disposition:** **Autofix.** Select one isolation convention and teardown guarantee. The test libraries are now installed, so the previous dependency-status concern is closed.

## Low findings

None.

## Good-spine checklist verdict

| Check | Verdict | Judgment |
|---|---|---|
| Fixes real divergence points | thin | Most major seams are now fixed; daily refresh and FR-22 remain material omissions. |
| AD Rules enforce their Prevents | adequate | Rules are substantially enforceable; lock order and expiry UoW need tightening. |
| Deferred cannot cause lower-level divergence | adequate | Production provider, moderation operations, commercial integrations and scale are legitimately deferred. |
| Named technology verified-current | adequate | Dependencies are installed/valid, but the rendered Expo patch is stale against the lock and Node patch currency is weak. |
| Ratifies Brownfield codebase | adequate | Dependency ownership, target layering and additive migration are explicit; this is now a credible cutover spine. |
| Covers source capabilities | thin | FR-18 and FR-22 are not fully covered despite the capability map. |
| Preserves inherited invariants | strong | Secure persistence, route/API semantics, UX state contracts and Brownfield constraints are preserved. |
| Owns or defers every dimension | adequate | Main dimensions are represented; prototype operations need a small closure rule. |

## GO criteria

Change **HOLD → GO** when both high findings are represented by enforceable AD Rules and the Capability Map points to them. The four medium findings may be fixed in the same distillation; they do not independently block story creation if explicitly assigned to the first engineering-baseline story.
