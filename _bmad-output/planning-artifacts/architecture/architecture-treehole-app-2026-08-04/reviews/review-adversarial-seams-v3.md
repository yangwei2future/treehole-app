# Final Adversarial Seam Gate v3 — treehole-app Architecture

- **Target:** latest `ARCHITECTURE-SPINE.md`, focused on AD-1, AD-15, AD-17–AD-23
- **Deterministic lint:** pass, 0 findings
- **Verdict:** **GO — architecture is sufficiently convergent for parallel implementation.**
- **Counts:** Critical 0 · High 0 · Medium 4 · Low 2

## 1. v2 High replay

| v2 finding | Final result | Why incompatible implementations are now excluded |
|---|---|---|
| H1 Expiry command/UoW/capacity integration | **Closed** | AD-15 names `InvitationExpiryService`; AD-18 fixes per-item UoW, injected clock, unique refund event, target-post expiry inside create UoW, capacity-sensitive lazy expiry and maintenance batching. A create path that trusts stale pending rows is non-compliant. |
| H2 Daily refresh semantics/date key | **Closed** | AD-20 fixes Asia/Shanghai business date, 3/10/25 allowances, top-up formula `max(0, allowance-current_balance)`, zero event, permanent unique business key and ledger-sum balance. Accumulate-vs-reset implementations can no longer both comply. |
| H3 Idempotency operation coverage | **Closed** | AD-17 applies to every external command, adds block/agreement operations, stable operation constants, wait/replay, canonical hash, committed-conflict storage and domain uniqueness after cleanup. Profile is explicitly assigned versioned `If-Match`. |
| H4 Agreement authority | **Closed** | AD-1 makes server agreement rows authoritative; bootstrap returns required/accepted versions and local cache cannot bypass SafetyGate. Local-only and server-authoritative implementations are no longer both valid. |

## 2. Important v2 Medium replay

| v2 medium | Final result |
|---|---|
| Lock order/deadlock handling | **Closed by AD-22:** class/ID order, two bounded retries and stable 503. |
| Idempotency failure/crash semantics | **Closed by AD-17:** pre-claim validation excluded, committed conflicts stored, concurrent same-hash waits/replays, claim/write same UoW. |
| DTO source/random cursor | **Closed by AD-19:** versioned route schemas/fixtures, exclusive cursor, null terminal cursor and seeded random rank cursor. |
| Snapshot redaction/access/reset | **Closed by AD-14/23:** server capture, one redactor, allowlisted fields, 500-char cap, no user DTO/route, safety-admin repository, demo reset deletion. |
| Runtime/schema/reset lifecycle | **Closed by AD-22:** startup order, readiness schema check, graceful shutdown, guarded reset and session-epoch rotation. |

## 3. Original adversarial implementations replayed

### Pair A — ledger-derived vs stored counters

The stored-counter variant now violates AD-16. Coin balance must be ledger sum, capacity must derive from `pending|accepted`, and user/post rows are lock anchors rather than duplicate counters. Only the ledger/invitation-derived implementation survives.

### Pair B — cursor/replay vs offset/ack

The offset/ack variant now violates AD-17/19. The server must persist/replay idempotent results and list contracts must use the specified opaque exclusive cursor; Discover random must retain a server-issued seed. Only the contract-fixture/cursor/replay implementation survives.

### Pair C — local agreement vs server agreement

The local-authority variant now violates AD-1. AsyncStorage is display cache only; navigation eligibility comes from server-reported versions.

### Pair D — client evidence vs server evidence

The client-supplied evidence variant violates AD-14/23. ReportCommandService resolves and redacts evidence server-side, and no evidence field exists in user contracts.

## 4. Remaining Medium findings — non-blocking story clarifications

### [Medium] M1 — Coin-affecting commands should make anchor locking explicit in their AC

AD-16 calls user rows lock anchors and AD-22 fixes lock order, which is enough to reject counter-based truth. To avoid an implementer reading `SUM(ledger)` before acquiring the user lock, stories for post charge, invite charge/refund and daily top-up should explicitly assert: lock user anchor first, compute balance inside the same UoW, then append the uniquely-keyed ledger event. A concurrency test should race publish, invite and refresh against one user and prove no overspend.

### [Medium] M2 — Bounded expiry before reads needs target/scoping behavior in tests

AD-18 guarantees target-post expiry inside invitation create, so write correctness is safe. For PostDetail/Messages reads, a bounded global batch could theoretically process unrelated rows first and temporarily show a stale pending item. Contract tests should require either target/user-scoped expiry before those reads or repeated bounded batches until no relevant due row remains. This is presentation freshness, not mutation integrity.

### [Medium] M3 — `If-Match` profile retry needs a deterministic client recovery rule

Profile update is duplicate-safe, but after “commit then response lost,” retrying the old version returns a conflict rather than replaying success. Define the client rule in the profile story: on version conflict, refetch; if the authoritative fields equal the attempted payload, treat it as success, otherwise preserve input and show the conflict. Alternatively include profile under AD-17.

### [Medium] M4 — Transaction-wrapped integration fixtures must share the command UoW seam

AD-22 says every fixture begins a transaction and rolls back, while AD-15 says commands open one UoW. The test harness should inject a transaction-bound UoW/savepoint adapter or use per-test schema cleanup; it must not let a command acquire a separate pool connection whose commit escapes the fixture rollback. One harness contract test is sufficient.

## 5. Low findings

### [Low] L1 — Migration runner concurrency/checksum remains implicit

Add an advisory lock and migration checksum/version table when implementing AD-10/22 so parallel startup cannot apply the same migration twice. This does not block the controlled single-API prototype.

### [Low] L2 — Session epoch verification mechanism should be named in the reset story

AD-22 requires epoch rotation. The implementation must either embed epoch in JWT and compare it to persisted server state during authentication or rotate the signing key/config in a deterministic demo-safe way. A reset test should prove a pre-reset token returns 401.

## 6. Final gate

The architecture now fixes the real shared seams:

- one command owner and one UoW per multi-entity operation;
- ledger/invitation/conversation rows as canonical truth;
- replayable idempotency with stable operation identity;
- one expiry clock and owner;
- contract fixtures and cursor semantics;
- server-owned privacy snapshot and access boundary;
- authoritative agreement state;
- deterministic lock, runtime and reset lifecycle.

The remaining items are precise acceptance/test notes and do not permit two production implementations to choose incompatible domain truth or transaction ownership. They can be attached to their owning stories without another architecture revision.

**Final verdict: GO for parallel implementation.**
