# Architecture Spine Rubric Review — treehole-app interaction redesign

## Gate verdict

**Thin / not yet safe to hand to independent story builders.** The spine has a coherent paradigm, useful boundaries, broad spec traceability and clean mechanics, but several load-bearing rules either contradict inherited constraints or leave transaction/security ownership undecided. Fix the high findings before epics/stories use this as their consistency contract; the medium findings can close in the same update without expanding the spine materially.

## Deterministic pass

`uv run .agents/skills/bmad-architecture/scripts/lint_spine.py --workspace _bmad-output/planning-artifacts/architecture/architecture-treehole-app-2026-08-04`

- Result: **pass**
- Findings: **0**
- No placeholders, duplicate AD IDs, missing Binds/Prevents/Rule fields, or mechanically unpinned stack versions.

## Good-spine checklist

| Check | Verdict | Judgment |
|---|---|---|
| Fixes real divergence points | thin | The major layers and boundaries are fixed, but expiry execution, all coin mutations, rate limiting/content governance and migration cutover remain open. |
| AD Rules enforce their Prevents | thin | Most rules are enforceable; AD-6/AD-9 conflict on authorization ownership and AD-7 lacks execution/ordering details needed to guarantee its data invariant. |
| Deferred cannot cause lower-level divergence | adequate | Production hosting, moderation operations, commercial providers and scaling are legitimately outside the controlled prototype, with revisit gates stated. |
| Named technology verified-current | adequate | Package versions exist and core locked versions match the root lockfile; Node 22.13.x is stale within its supported line and test dependencies are target rather than installed state. |
| Ratifies Brownfield codebase | thin | It correctly replaces the monolithic server and Express split, but omits the non-destructive migration/cutover rule required by the source PRD. |
| Covers source capabilities | thin | Most FR groups map to ADs, but FR-18 and FR-22 have no effective architectural rule and the FR-8/FR-9 post-cost transaction is not covered by AD-7. |
| Preserves inherited invariants | broken | AD-4 explicitly puts session data in AsyncStorage, weakening project-context's secure token persistence requirement. |
| Owns or explicitly defers every dimension | thin | Structural, data, security and test dimensions appear, but local environment operations and time-based work ownership are incomplete. |

## Critical findings

None.

## High findings

### 1. Session token persistence weakens an inherited security invariant

- **Location:** AD-1, AD-4; `.memlog.md` session/AsyncStorage decisions; `_bmad-output/project-context.md` Framework-Specific Rules
- **Impact:** AD-4 says “session, agreement and keyed drafts use AsyncStorage.” AsyncStorage is an unencrypted general persistence mechanism, while the inherited project context requires a securely persisted token. Builders following the spine would be forced into a weaker mobile token store; Web and native also need different storage threat models.
- **Why this is a spine problem:** Session storage is a cross-feature invariant. If auth, logout and bootstrap stories choose independently, token location and cleanup semantics diverge.
- **Disposition:** **Autofix.** Amend AD-1/AD-4: a `SessionStorage` port is owned by session; native token uses an Expo 57-compatible secure credential store, Web uses an explicitly chosen protected strategy, while agreement/drafts may use AsyncStorage. Logout/reset clears all adapters atomically. Update the memlog decision rather than silently changing only the rendering.

### 2. AD-6 and AD-9 assign object authorization to incompatible layers

- **Location:** AD-6 “routes validate/authorize then call services”; AD-9 “Object authorization is repository-scoped”
- **Impact:** One story can authorize in the route while another relies on acting-user predicates in repositories. This duplicates policy, makes transaction-time authorization stale, and undermines the uniform 404 non-disclosure contract.
- **Why this is a spine problem:** The architecture's central purpose is to give authorization one owner. Both rules cannot be followed literally without duplication.
- **Disposition:** **Autofix.** Narrow AD-6 to “routes authenticate and validate transport shape”; services invoke acting-user-scoped repository operations and own domain/state authorization inside the transaction. Keep AD-9 as the object lookup rule and clarify where non-resource capability checks live.

### 3. The 24-hour invitation expiry has no execution owner

- **Location:** AD-7; Structural Seed; Deferred queues; EXPERIENCE.md invitation state machine
- **Impact:** The source requires `pending → expired` after 24 hours with exactly-once refund and slot release. The spine defines the transition transaction but not what triggers it. Independent units could implement request-time lazy expiry, an in-process timer, a cron process or no expiry at all; in-process timers also fail across restarts.
- **Why this is a spine problem:** The choice changes operational topology, consistency timing and test contracts. “Queues deferred” does not resolve a required MVP clock-driven capability.
- **Disposition:** **Discuss, then encode.** For the controlled prototype, choose one owner—prefer a deterministic reconciliation command/job plus read-time reconciliation if immediate visibility is required—and bind clock injection, batch locking and idempotent refund behavior. Defer only the production scheduler/provider, not expiry semantics.

### 4. Coin integrity is only specified for invitations, leaving FR-8/FR-9 and FR-18 divergent

- **Location:** AD-7; Capability → Architecture Map rows “Compose and cost” / “Profile and coins”; PRD FR-8, FR-9, FR-18
- **Impact:** AD-7's heading and Rule govern invitation create/accept/terminal transitions. They do not state that publishing a post with extra slots and charging 5 coins per extra slot is one idempotent transaction, nor that daily refresh is timezone-defined, concurrency-safe and ledgered exactly once. Different stories could duplicate posts, partially charge, or refresh a balance twice.
- **Why this is a spine problem:** All coin writers share one ledger and balance invariant; their transaction/idempotency rules cannot be inferred safely from an invitation-specific AD.
- **Disposition:** **Autofix.** Add a general coin-ledger AD or broaden AD-7 into “coin and capacity mutations”: every balance mutation locks the user, writes balance + ledger in one transaction, uses a named idempotency scope, and has a uniqueness key. Explicitly bind post publish cost and daily refresh, including business timezone and reset-vs-increment formula.

### 5. Brownfield migration does not preserve the PRD's non-destructive cutover constraint

- **Location:** AD-10, Structural Seed ERD, Deferred; PRD §4.1 Brownfield migration boundary
- **Impact:** The target model introduces invitations, conversation members, agreements and blocks while the current server uses `fishes`, array-valued conversation users and immediate conversation creation. AD-10 says migrations are append-only but does not prohibit destructive cleanup, define safe defaults/backfill, or state when old read/write paths stop. Builders could reset demo data or create incompatible parallel schemas despite the source explicitly requiring safe defaults and no destructive cleanup.
- **Why this is a spine problem:** Data migration and cutover order bind every vertical slice that touches posts, invitations and conversations.
- **Disposition:** **Autofix.** Add an adopted Brownfield transition AD: additive schema first, deterministic backfill/defaults, new-path transaction tests, read compatibility during the cutover, then removal of legacy writes; no destructive reset of user data. Put the exact legacy→target table/endpoint mapping in a companion migration plan if too detailed for the spine.

### 6. FR-22 rate limiting and content-governance boundaries are mapped but not architected

- **Location:** Capability → Architecture Map “Safety and consistency”; AD-3, AD-9, AD-14; Structural Seed middleware
- **Impact:** FR-22 requires rate limits for login, posting, fishing, messaging and reports plus content-governance states and safe error mapping. No AD owns limiter policy/keying/storage, trusted proxy behavior, content guard placement, or governance state enforcement on read paths. AD-14 only constrains diagnostics; the map gives a false impression that FR-22 is covered.
- **Why this is a spine problem:** Separate route stories will otherwise choose incompatible limiter keys/status codes and can forget to filter removed/reported content.
- **Disposition:** **Discuss/autofix.** Add a prototype abuse-boundary AD: one middleware/service owns stable rate-limit buckets keyed by actor/IP as appropriate, produces the shared safe error, and services/repositories enforce governance visibility. Provider/distributed storage may remain Deferred until non-local deployment.

## Medium findings

### 7. AD-7 does not fix lock order or idempotency-key scope

- **Location:** AD-7
- **Impact:** “Lock affected rows” and “an idempotency key” are not enough to stop create/accept/block stories from choosing different lock orders or keys scoped globally vs per actor/operation, causing deadlocks or cross-operation collisions.
- **Disposition:** **Autofix.** State a deterministic lock order and key uniqueness tuple such as `(actor_id, operation, idempotency_key)`, plus retention/replay response semantics.

### 8. Controlled-prototype operations are present only as topology, not an executable environment contract

- **Location:** AD-10, AD-13, Structural Seed deployment diagram, Deferred
- **Impact:** Dev/test/demo database isolation, migration-before-start ordering, seed/reset authorization, health/readiness, graceful pool shutdown and the supported LAN HTTP exception are not owned. Production provider deferral is valid, but lower-level startup stories can still diverge locally.
- **Disposition:** **Autofix or defer explicitly.** Add a compact environment matrix and an operations rule for startup order, health/readiness and shutdown; keep provider/TLS selection deferred.

### 9. Node baseline is pinned to an old patch without a repository pin

- **Location:** Stack `Node.js 22.13.x LTS baseline`
- **Impact:** The repository has no `.nvmrc`, `.node-version` or `engines`, while the latest supported v22 patch is 22.23.1 as of this review. Pinning 22.13.x neither ratifies the repo nor represents the current security-patched v22 baseline. Node 22 remains a supported LTS line, so this is not a major-line blocker. [Official Node v22 archive](https://nodejs.org/download/release/latest-v22.x/)
- **Disposition:** **Autofix.** Choose a supported baseline (latest v22 patch if Expo verification requires v22, or verified Node 24 LTS), add the repository version pin/`engines`, and record the verification date/source in the memlog.

### 10. Test dependency status and database isolation are underspecified

- **Location:** AD-12, Stack
- **Impact:** `jest-expo 57.0.3` and React Native Testing Library `14.0.1` exist but are not installed in the current lockfile; the Stack table does not distinguish target additions from locked Brownfield dependencies. “isolated database data” also leaves transaction rollback, per-worker schema/database or serial execution open.
- **Disposition:** **Autofix.** Mark test packages as planned until locked, and choose one DB isolation convention plus teardown guarantee.

## Low findings

None.

## What holds up

- The named paradigm is appropriate for a small Brownfield Expo/Express/PostgreSQL product and the dependency direction is easy to follow.
- AD-1/2/3/5/10/11/12/13/14 address genuine cross-story divergence rather than restating the whole solution.
- The API status taxonomy matches the revised PRD and UX contract: 401 unauthenticated, 404 missing-or-object-unauthorized, 409 state conflict, 422 validation.
- Root locked package versions match the Stack for Expo, React, React Native, navigation, AsyncStorage, Express, PostgreSQL client, JWT and bcryptjs; proposed test versions exist and declare compatible broad peers.
- Production hosting, commercial providers, real-time transport, moderation operations and scaling are honestly deferred with sensible revisit conditions for a controlled prototype.
- Capability mapping covers all FR number ranges and the structural seed stays compact enough for a build substrate.

## Finding counts

- Critical: 0
- High: 6
- Medium: 4
- Low: 0
