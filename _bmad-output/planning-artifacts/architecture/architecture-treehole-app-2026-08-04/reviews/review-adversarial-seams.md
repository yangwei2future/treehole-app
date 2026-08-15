# Adversarial Architecture Review — Seams & Data Integrity

- **Target:** `ARCHITECTURE-SPINE.md`
- **Lens:** construct two independently-built implementations that both satisfy every current AD but cannot safely interoperate
- **Deterministic lint:** pass, 0 findings
- **Verdict:** **HOLD implementation beyond scaffolding.** The paradigm and layer boundaries are sound, but the spine leaves several shared mutation/data-authority decisions open. Two compliant vertical slices can corrupt coin/slot invariants or expose incompatible API behavior without technically violating an AD.
- **Counts:** Critical 2 · High 7 · Medium 4

## 1. Counterexample pair A — both follow AD-6/7/10, but money and slots diverge

### Implementation A: ledger-derived / invitation-derived

- `coin_ledger` is the sole balance truth; balance is `SUM(amount)`.
- Available slots are `max_fishers - COUNT(invitations WHERE state IN ('pending','accepted'))`.
- `InvitationService` opens one transaction and passes its database client to every repository.
- Refund is a unique positive ledger event; no user/post counters are updated.

### Implementation B: stored counters / independently callable services

- `users.coins` is authoritative; ledger is audit history.
- `posts.fished_count` is authoritative; invitations are secondary records.
- `InvitationService` begins a transaction, then calls `CoinService.refund()`, whose repository acquires its own pool connection because no AD mandates transaction-context propagation.
- Refund updates `users.coins`, `posts.fished_count` and inserts a ledger row.

Both implementations can claim:

- services own transactions and repositories own SQL (AD-6);
- invitation changes lock rows and use unique constraints/idempotency (AD-7);
- migrations are schema truth (AD-10).

They are still incompatible. A mixed implementation double-counts or ignores balances; B can commit the inner refund while the invitation transition rolls back; A and B produce different available-slot results after a repair, migration or partial failure.

## 2. Counterexample pair B — both follow AD-3/4/11, but clients cannot consume the same API

### Implementation C: resource-return + cursor

- Mutations return the authoritative resource snapshot and affected summaries: invitation, post slots, coin balance.
- Message pagination uses an opaque cursor based on `(created_at,id)`.
- Client hooks invalidate named query keys returned by a central mutation map.
- Idempotency is an `Idempotency-Key` header scoped to `(user, operation)` and replays the stored response.

### Implementation D: acknowledgement + offset

- Mutations return `{code:0,data:{id}}`; each screen refreshes what it thinks changed.
- Message pagination uses `page/pageSize`.
- Each feature hook owns an independent cache and does not know that invite create changes Discover, header coins and Messages.
- “Idempotency” means only domain unique constraints; reused requests return 409 instead of replaying success.

Both satisfy the current normalized error envelope, local feature state and cancellable reads. They do not share request parameters, success shape, retry semantics or cross-feature freshness. A C client against a D server loses pagination and may report a successful retry as an error; a D client against a C server can display stale coins/slots indefinitely.

## 3. Critical findings

### [Critical] C1 — No single mutation owner or mandatory Unit of Work across feature services

**Conflict:** AD-6 says services own transactions, while the capability map assigns Compose to “posts feature/service, coin service” and block spans safety, invitations, coins, posts and conversations. The spine does not say which service owns each cross-feature command, whether one service may call another, or how repositories are bound to the same connection.

**Failure construction:**

1. `PostService.create()` begins transaction T1.
2. It calls `CoinService.charge()`, which begins/commits T2 because both are valid “services owning transactions.”
3. Post insert fails; T1 rolls back, T2 remains charged.
4. Or `BlockService` marks the block, while per-invitation refund repositories use different connections; only a subset commits.

**Required spine rule:**

- One application-command service owns each cross-aggregate transaction: `CreatePost`, `CreateInvitation`, `ResolveInvitation`, `BlockUser`, `RefreshDailyCoins`.
- Domain services called inside it are pure or accept the caller's Unit of Work; they never begin nested transactions.
- Every repository mutation inside a command must receive the same explicit `tx`/client; repository methods must not silently fall back to the pool when a transaction is required.
- Fix a global lock order, e.g. users by ID → posts → invitations by ID → conversations → ledger, including multi-invitation block transitions.

Until fixed, AD-7's “one transaction” is not enforceable at the layer seam.

### [Critical] C2 — Coin balance and post capacity have no canonical source of truth

**Conflict:** the spine names coins, ledger, slots and locks but never chooses whether current values are stored counters or derived facts. The ER diagram does not carry balances/capacity, and AD-7 does not define the invariant formula.

**Divergences:**

- `users.coins` authoritative vs ledger sum authoritative.
- `posts.fished_count` authoritative vs active invitation count authoritative.
- Daily refresh as “set balance to allowance” vs “append allowance delta.”
- An accepted conversation later blocked: count remains consumed under PRD, but a generic “active invitations” query might release it.

**Required spine rule:** choose and name the truth:

- If stored balance: every coin event atomically updates `users.coin_balance` and inserts one ledger event with a unique business-event key; assert non-negative balance and reconcile balance against ledger in tests.
- If ledger-derived: no writable balance column; define opening/daily-reset representation and query performance policy.
- Define capacity as a formula over invitation terminal states, or a stored `reserved_count`; do not allow both to be authoritative.
- Define daily refresh timezone/date key and whether it tops up, resets, or grants a delta.

This is a direct financial/data-integrity gate even for virtual currency.

## 4. High findings

### [High] H1 — AD-9 authorization placement conflicts with trusted cross-user mutations

AD-6 says routes validate/authorize; AD-9 says authorization is repository-scoped. A repository filtered by the acting user works for “read my profile” but not for an author rejecting an invitation and refunding the inviter, or for blocking another user and closing shared conversations. Teams can either bypass scoped repositories for internal updates or incorrectly require ownership of the counterparty row.

**Fix:** distinguish `authorized selectors` from `trusted command repositories`. Route middleware authenticates only. Command service authorizes by loading the aggregate through an actor-scoped selector, then performs internal cross-user mutations through repositories bound to the same UoW. No route decides object authorization and no client-supplied identity enters the command. Add negative tests per resource/action matrix.

### [High] H2 — Idempotency is named but not a protocol

AD-7 mentions a key only for invitation transitions; the Mutation convention says server idempotency is authoritative but does not define it. Posts, messages, reports, profile writes and block/unblock can still duplicate under offline retry.

**Fix:** define:

- transport location (`Idempotency-Key`), generator ownership, key scope `(actor, operation, key)`, payload hash, TTL and storage;
- identical-key/same-payload response replay, identical-key/different-payload 409;
- whether failures are recorded and which are retryable;
- required operations: post create, invitation create/resolve, message send, report, block, daily refresh;
- response must replay the first resource ID and authoritative snapshots.

### [High] H3 — No shared API contract owner for success DTOs, pagination and normalization

AD-3 fixes only the envelope/error taxonomy. It does not bind request fields, response resource shapes, pagination, enum values or snake_case → camelCase conversion. JavaScript provides no compiler backstop. Messages explicitly require load-older behavior, while Discover uses finite batches; offset and cursor implementations both remain compliant.

**Fix:** make route schemas (or an OpenAPI/JSON Schema contract) the source of truth, versioned with server tests and consumed by client services. At minimum bind:

- cursor pagination shape and stable `(created_at,id)` ordering for messages;
- finite-batch cursor/limit for Discover;
- canonical resource/enum DTOs and boundary normalization owner;
- mutation results that include all changed aggregates or a canonical invalidation list.

### [High] H4 — Local feature hooks lack a cross-feature mutation reconciliation contract

One command changes multiple independently displayed resources:

- create invitation changes post slots, inviter coins, PostDetail state and Messages;
- accept creates conversation and removes pending invitation;
- block affects Discover, invitations, Chat, Messages and SafetyCenter;
- daily refresh changes Profile, AppHeader and every CostSummary.

AD-4 forbids a general global store but does not say how these local hooks converge. One team can refresh on focus; another can optimistically patch; another can remain stale.

**Fix:** keep local feature state, but define one mutation-effects registry or event/invalidation interface. Every mutation returns authoritative changed summaries and emits named effects/query keys. On focus is a safety net, not the only propagation. Define optimistic-update rollback ownership if used; otherwise prohibit optimism for coin/slot state.

### [High] H5 — 24-hour expiry has no clock or execution owner

AD-7 lists `expire`, but no layer owns detecting expiration. A lazy read transition, an interval in the API process and a cron process all comply yet produce different refund timing. Production scheduling is deferred, but the controlled prototype still promises 24-hour expiry/refund behavior.

**Fix:** choose prototype semantics: e.g. server-side UTC clock injected into invitation service; every invitation list/create/resolve command first expires eligible rows transactionally, plus an explicit deterministic `expire-invitations` command for tests/demo. If an interval runs, state it as best-effort only; correctness cannot depend on it. Define timezone/date boundary separately for daily coins.

### [High] H6 — Agreement authority is split between SessionProvider, AsyncStorage and the database

AD-1 says SessionProvider owns agreement version, AD-4 permits persisted agreement in AsyncStorage, while the ER seed includes `AGREEMENTS`. Two compliant implementations can treat local agreement as authoritative or require a server record. They behave differently across Web/mobile, reinstall and multi-device login.

**Fix:** server agreement record `(user_id, version, accepted_at)` is authoritative; SessionProvider caches it only. Login/session bootstrap returns required/current agreement versions. Local cache may avoid flicker but never bypass SafetyGate when server requires a newer version. Define offline behavior and reset.

### [High] H7 — Report evidence ownership permits forged or over-collected snapshots

AD-14 says reports store a “minimal target snapshot” but does not say who captures it or its field/size/redaction boundary. UX asks for a necessary text snapshot. One implementation can accept snapshot text from the client; another reads it server-side; both look compliant. The former permits fabricated evidence and accidental full-conversation upload.

**Fix:** server resolves the actor-authorized target and captures an immutable, bounded excerpt/snapshot; client sends only target type/ID, reason and optional user detail. Define allowed target types, maximum bytes, redaction, encryption/access role, deletion/reset behavior and behavior when target was already removed.

## 5. Medium findings

### [Medium] M1 — Block representation and multi-block races are implicit

The behavior is clear, but storage is not: directional block rows vs canonical unordered pairs, dual blocks, uniqueness and unblock when the other party still blocks. Persist conversation closure (`closed_reason='blocked'`) so permanent read-only does not derive from the current block row and accidentally reopen after unblock. Define multi-invitation lock order.

### [Medium] M2 — Controlled deployment lacks schema/app compatibility gate

AD-10 defines commands but not boot order. Two setups can seed automatically or manually, run the API before migrations, or reset while clients retain valid-looking JWTs. Add explicit `install → migrate → seed → API → Expo` flow, schema-version readiness check/health endpoint, and prohibit automatic seed/reset at API startup. Reset should rotate a dataset/session epoch or invalidate all demo JWTs.

### [Medium] M3 — Session token storage risk is not explicitly accepted or mitigated

AD-4 currently allows session in AsyncStorage. For a controlled synthetic-data prototype this may be an accepted limitation, but the spine should state it. If native secure storage is required, define SecureStore/native and Web storage strategy; otherwise label AsyncStorage token persistence as prototype-only and retain short JWT expiry/reset invalidation.

### [Medium] M4 — Migration concurrency/version naming is underspecified

“Ordered append-only migrations” still allows two stories to create the same sequence and two API processes to migrate concurrently. Define filename/version allocation, migrations table with checksum, advisory lock and rollback/forward-fix convention. This matters before parallel story work begins.

## 6. Seam ownership matrix required before implementation

| Shared mutation/data | Sole command owner | Canonical truth to decide | Readers/invalidations |
|---|---|---|---|
| Post creation + capacity purchase | CreatePost service | post + coin event in one UoW | Discover, Profile/Header coins |
| Invitation create | CreateInvitation service | invitation + capacity invariant + coin event | PostDetail, Discover, Messages, coins |
| Invitation resolve/expire | ResolveInvitation service | invitation terminal state + refund/conversation | Messages, Chat, slots, coins |
| Block/unblock | BlockUser service | directional block + permanent conversation closure | all content/interaction features |
| Daily refresh | RefreshDailyCoins service | date key + balance/ledger rule | Profile/Header/CostSummary |
| Agreement acceptance | Agreement service | server agreement record | SessionProvider/navigation |
| Report submission | Report service | server-captured bounded evidence | Report receipt/SafetyCenter if exposed |

## 7. Gate recommendation

The current spine is strong on layering, environment secrecy, state-machine intent, privacy diagnostics and test boundaries. It is not yet a safe substrate for parallel vertical slices because the most shared state is assigned to multiple feature services without a single command/UoW owner or canonical data truth.

**Gate:**

- Scaffolding, theme, navigation shell and read-only screens may proceed.
- Do not independently implement coins/posts/invitations/blocking/messages mutations until C1–C2 and H1–H5 are fixed in stable ADs.
- H6–H7 should close before session/report stories.

**Final verdict:** `HOLD parallel mutation implementation; GO for non-mutating foundation work.`
