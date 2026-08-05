# Adversarial Seam Review v2 — treehole-app Architecture

- **Target:** `ARCHITECTURE-SPINE.md` (latest)
- **Deterministic lint:** pass, 0 findings
- **Verdict:** **HOLD unrestricted parallel mutation implementation; GO for foundation/read work and for mutation stories whose remaining High is explicitly closed in-story before code.**
- **Counts:** Critical 0 · High 4 · Medium 5 · Low 2

## 1. Previous counterexamples replayed

| Seam | v1 incompatible choices | v2 result |
|---|---|---|
| Command ownership | post/invitation/block services could call coin service with nested transactions | **Closed.** AD-15 assigns top-level command owners; commands cannot call commands. |
| Unit of Work | repositories could acquire independent pool connections | **Closed for named commands.** AD-6/7/15 require one injected UoW and transaction-scoped repositories. Expiry remains underspecified; see H1. |
| Coin truth | mutable `users.coins` vs ledger sum | **Closed.** AD-16 makes ledger sum authoritative and prohibits mutable balance. Daily refresh event semantics remain open; see H2. |
| Slot truth | `fished_count` vs active invitation count | **Closed.** AD-16 derives occupied slots from `pending|accepted`. |
| Idempotency | unique constraints vs stored response replay | **Mostly closed.** AD-17 defines key scope, request hash, same-response replay and atomic claim. Operation coverage remains incomplete; see H3. |
| Expiry clock | endpoint-local time/lazy/cron choices | **Partially closed.** AD-18 injects one clock and one service, but command/UoW and capacity-sensitive invocation are not complete; see H1. |
| DTO/cursor | offset vs cursor, rows crossing API | **Mostly closed.** AD-19 fixes envelope, mapper, cursor tuple/order and serialized types. Contract artifact ownership/random feed need refinement; see H4/M3. |
| Privacy snapshot | client-supplied/full conversation vs server-captured excerpt | **Closed.** AD-14 makes ReportCommandService fetch server-side, redacted, ≤500 chars, and forbids client evidence text. |

The original ledger-derived implementation A is now the only compliant data model; stored-counter implementation B violates AD-16. The original cursor implementation C is selected; offset implementation D violates AD-19. This is meaningful convergence.

## 2. High findings

### [High] H1 — Expiry is not fully integrated into command ownership/UoW or capacity checks

AD-18 names `InvitationExpiryService`, but AD-15's exhaustive command-owner list omits it. It does not say whether `expireDue()`:

- opens one transaction for the batch, one per invitation, or receives a caller UoW;
- follows the same row lock order and ledger event uniqueness as reject/cancel;
- may be called inside `InvitationCommandService.create()` without violating “commands never call commands.”

More importantly, only Messages/PostDetail reads invoke expiry. `CreateInvitation` is the capacity-sensitive path: an expired pending row still counts under AD-16 and can make a post falsely full if nobody first opens Messages/PostDetail.

**Two still-compliant outcomes:** team A lazily expires only on the named reads; team B expires before create. They return different slot availability for the same database.

**Close by:** add `InvitationExpiryService` to AD-15 as a top-level command with explicit per-batch/per-item UoW; require create-invitation and any capacity query to expire eligible rows for the target post in the same command/UoW (or define a single SQL capacity predicate that excludes expired rows plus atomic refund maintenance). Define ledger business-event keys for expiry refunds.

### [High] H2 — Ledger truth is fixed, but daily refresh/grant semantics and day key are not

AD-15 calls `CoinRefreshService` a “daily grant”; PRD/legacy behavior calls it “每日刷新.” With ledger sum authoritative, both of these remain possible:

- append `+3` once each day (balance accumulates);
- append `allowance - current_balance` once each day (balance resets/tops down to allowance).

They are financially incompatible yet satisfy AD-16. The timezone/date key is also absent; UTC timestamps alone do not choose whether the user day is UTC or China time. Idempotency-key expiry is not a substitute for a permanent unique daily business event.

**Close by:** define exact formula, membership allowance source, canonical timezone, `refresh_date`, and unique ledger business key `(user_id, type='daily_refresh', refresh_date)`. State whether a negative adjustment is allowed when current balance exceeds allowance.

### [High] H3 — Idempotency protocol omits block/unblock and agreement/profile writes

AD-17 binds publish, invitation, message, coin refresh and report, but AD-15 also owns block, and the product has agreement/profile writes. A client timing out after `BlockCommandService` commits can retry; one implementation uses block-row upsert and one returns 409/already blocked. Report UX and global Mutation convention expect predictable retry behavior.

**Close by:** either require AD-17 for every externally-triggered command or explicitly list natural-idempotent exceptions with replay semantics. At minimum include block/unblock and agreement acceptance; define profile update as last-write/conditional-version rather than silently relying on duplicate execution. Domain uniqueness must survive idempotency-record cleanup.

### [High] H4 — Agreement authority remains split between local storage and server persistence

AD-1 says SessionProvider owns agreement version; AD-4 persists agreement in AsyncStorage; the ER seed includes `AGREEMENTS`. A native team can treat the local value as authoritative, while the server team records acceptance and requires it. Both can cite the spine. They diverge after reinstall, Web login, reset or terms version change.

**Close by:** make server `(user_id, agreement_version, accepted_at)` authoritative. SessionProvider only caches/bootstrap-displays it. Login/session response includes accepted and required versions; local cache cannot bypass SafetyGate. Assign `AgreementCommandService` and its idempotency/version behavior.

## 3. Medium findings

### [Medium] M1 — No global row-lock order or transaction retry rule

Block, invitation accept/create, expiry and coin refresh can lock overlapping users/posts/invitations in different orders. Integrity survives PostgreSQL deadlock abort, but clients can see nondeterministic 500s. Fix a lock order and map serialization/deadlock errors to bounded server retry or retryable 409/503.

### [Medium] M2 — Idempotency final-response storage needs failure semantics

AD-17 says store final status/body in the same UoW as domain write. Specify whether 4xx validation/state conflicts are stored, how an in-progress concurrent duplicate waits/replays, and what happens after a process crash before an HTTP response but after commit. The intended design supports this; tests need the exact states.

### [Medium] M3 — DTO mappers lack a declared contract artifact owner; random Discover conflicts with universal descending order

AD-19 chooses DTO mappers but not the artifact client teams read (route schemas/OpenAPI/contract fixtures). Also, applying deterministic timestamp-descending order to every list makes the PRD's `random` Discover filter non-random. Define server route schemas/fixtures as canonical and either exempt random feed with a stable seeded cursor or rename it to latest.

### [Medium] M4 — Privacy redaction/access/retention are not mechanically defined

Server capture and 500-character cap are strong. Parallel implementations can still redact different identifiers or expose snapshots through a generic report DTO. Define the redaction function owner, allowed snapshot source fields, report-reader authorization, exclusion from normal user DTOs, and reset/deletion behavior. Public retention can remain deferred.

### [Medium] M5 — Schema/app compatibility and reset invalidation remain operationally open

AD-10 fixes additive migration and cutover, but no readiness/schema-version gate prevents the app starting on an old schema. `reset` can recreate users while native SecureStore/Web session still holds an old JWT. Add explicit install→migrate→seed→API order, health/readiness schema check, and demo dataset/session epoch rotation on reset.

## 4. Low findings

### [Low] L1 — Stable operation names for idempotency are not enumerated

`actor:operation:key` requires operation strings to remain stable across route refactors. Define constants such as `post.publish.v1`, `message.send.v1`, not HTTP path-derived names.

### [Low] L2 — Cursor tie/order mechanics should be contract-tested

Opaque `(timestamp,id)` is sufficient, but state inclusive/exclusive boundary and null `next_cursor` behavior. Contract tests should insert identical timestamps to prove no duplicates/gaps.

## 5. Parallel implementation gate

### Safe to parallelize now

- app/server scaffolding, dependency boundary, migrations runner and test harness;
- theme/components/navigation/session transport adapters, excluding agreement authority behavior;
- read-only DTO mapper infrastructure and cursor codec/tests;
- privacy-safe logger and Report snapshot redaction primitive;
- repository/query work that does not choose unresolved daily/expiry semantics.

### Hold until findings close

- invitation create/expiry/refund/capacity work: H1;
- coin refresh/ledger migration: H2;
- block/agreement/profile retry contracts: H3;
- SafetyGate/session agreement persistence: H4.

## 6. Overall

The revised spine has eliminated both Critical divergence families from v1: there is now one command/UoW model and one ledger/invitation-derived data truth, and the idempotency/DTO/privacy decisions are materially implementation-grade. No Critical finding remains.

Four High seams still allow independently built stories to choose incompatible behavior, so the gate is **HOLD for unrestricted parallel mutation implementation**, not a general stop. Once H1–H4 become stable AD amendments, this architecture is suitable for full parallel implementation.
