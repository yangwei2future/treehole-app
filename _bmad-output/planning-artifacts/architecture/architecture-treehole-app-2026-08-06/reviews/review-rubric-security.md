# Rubric + Security/Data-Integrity Review

**Artifact:** `ARCHITECTURE-SPINE.md`
**Review lens:** BMad good-spine checklist, account security, privacy, deletion consistency, transaction/recovery boundaries
**Verdict:** **CHANGES REQUIRED** — the spine has a strong paradigm and covers nearly every feature-altitude dimension, but four unresolved consistency/security seams can create duplicate identities, resurrect deleted personal data, or delete an account after cancellation. These are architecture-level divergence points and must be bound before implementation.

## Executive assessment

The proposed modular-monolith/hexagonal boundary is coherent and appropriately conservative for this brownfield application. The document is unusually good at stating transaction ownership, external-side-effect handling, session invalidation, data minimization, and production/test separation. The deterministic spine lint passes with zero findings.

The remaining weaknesses are not formatting or implementation details. They sit exactly where independently built units could make incompatible choices:

1. Redis one-time credentials cannot be atomically consumed with PostgreSQL account creation/change operations under the current contract.
2. A cooling-period cancellation can race a claimed deletion worker because no irreversible purge transition/guard is defined.
3. Phone uniqueness and the permanent ban list are not stable across HMAC key rotation.
4. The deletion policy does not classify all persisted datasets or define a restore-time erasure mechanism, so backup recovery can resurrect deleted PII.

Until these are fixed, the spine is not safe to hand directly to independent implementation units.

## Good-spine checklist

| Checklist item | Result | Assessment |
| --- | --- | --- |
| Fixes the real divergence points for the level below | **Partial** | Strong coverage of auth/session/SMS/deletion boundaries, but the cross-store ticket transaction, cancellation-vs-purge transition, key-rotation lookup behavior, and restore-time erasure contract remain open. |
| Every AD Rule is enforceable and prevents its stated divergence | **Partial** | Most rules are testable. AD-14's “一次性消费,” AD-17's retry model, AD-8/AD-9's versioned HMAC behavior, and AD-5/6's deletion completeness are underspecified and cannot yet be proven by tests. |
| Deferred contains no hidden divergence | **Fail** | Deferring the HMAC/encryption key product *and rotation cycle* without fixing a provider-neutral rotation protocol allows incompatible uniqueness/ban-list implementations. Backup retention and erasure replay are not deferred or decided. |
| Named technology is verified-current | **Partial** | Versions are pinned and official references are listed. However “Aliyun Dysmsapi SDK 4.6.0” lacks the exact package/module identifier and verification date, so the pin is not reproducible from the artifact alone. |
| Ratifies rather than contradicts brownfield | **Pass with caveat** | It retains Expo/Express/PostgreSQL/Socket.IO, existing DTO/error/idempotency conventions, and stages migration compatibly. Redis/workers are additive. The new `AccountService` write boundary needs a precise exception for ordinary wallet mutations in the existing wallet module. |
| Covers source capabilities | **Pass with caveat** | It covers the accepted account requirements: SMS passwordless login, single session, phone change, deletion cooling period, admin deletion, 18+ declaration, anonymous identity, no search/public ID, and demo-data isolation. Nickname validation constraints and exact retained-data policy are missing. |
| Parent invariants preserved | **N/A** | No parent spine is declared. |
| Every owned dimension decided/deferred/open | **Partial** | Application, data, auth, external dependencies, migration, environments, and operations are present. Disaster recovery erasure, admin authorization boundary, cryptographic rotation protocol, and deletion retention matrix are silent or insufficiently bound. |

## Critical findings

### C1 — Cancellation can race permanent deletion

**Affected:** AD-6, AD-9, AD-17; `deletion_requests`; deletion worker
**Why this matters:** AD-6 permits cancellation any time during seven days. AD-17 permits a worker to claim and execute multiple destructive steps, but only keys work by `account_id + deletion_generation`; it does not define an atomic point after which cancellation is rejected. A worker can validate `pending_deletion`, release/advance its transaction, then a user cancels and becomes `active`, while the already-running worker deletes credentials/profile/media. Generation uniqueness prevents duplicate jobs, not this state race.

**Required architecture fix:** Add an enforceable purge gate. One viable rule is:

- At expiry, the worker atomically locks the account/deletion row and sets an irreversible `purge_started_at` (or a dedicated `deleting` lifecycle state) only if status is still `pending_deletion`, generation matches, cancellation is absent, and database time is past `scheduled_for`.
- Cancellation uses the same row lock/conditional update and succeeds only while `purge_started_at IS NULL`.
- Every destructive step rechecks the captured generation/purge identity; an old generation may never act on a reactivated account.
- Admin deletion uses the same purge identity but may set it immediately.

This rule belongs in the spine; otherwise AccountService and the worker can implement incompatible transitions.

**Disposition:** **Autofix in spine before handoff.**

### C2 — Redis ticket consumption and PostgreSQL mutation have no atomic boundary

**Affected:** AD-8, AD-14, AD-16; registration/change/recovery tickets
**Why this matters:** The spine requires a Redis-backed, one-time `registration_ticket`, while account registration is a PostgreSQL transaction. There is no atomic transaction spanning both. Consuming Redis first can burn a valid ticket if PostgreSQL fails; committing PostgreSQL first permits concurrent/replayed use before Redis consumption. Phone uniqueness limits some duplication but does not make replay, response loss, initial-wallet issuance, or change-ticket workflows deterministic.

**Required architecture fix:** Bind a cross-store protocol. Recommended:

- Redis verifies OTP/rate limits, but successful verification creates a high-entropy ticket whose **nonce claim is durably inserted in PostgreSQL** under a unique constraint as part of the account-changing transaction.
- The PG transaction conditionally claims `(ticket_nonce, purpose, phone_hmac, account/session binding, expires_at)` and performs registration/change/cancellation exactly once.
- `Idempotency-Key` maps retries to the committed result; Redis cleanup is best-effort/outbox-driven.
- Concurrent claim losers receive the prior idempotent result or a stable `TICKET_USED`, never rerun side effects.

An alternative protocol is acceptable, but “one time” must be provable without a Redis/PG distributed transaction.

**Disposition:** **Discuss protocol, then encode as an AD/consistency rule.**

### C3 — HMAC key versioning breaks global phone uniqueness and permanent bans unless lookup/rotation is fixed

**Affected:** AD-8, AD-9, Deferred key management; `phone_credentials.phone_hmac UNIQUE`, `phone_banlist`
**Why this matters:** HMAC output changes when the key version changes. A simple unique constraint on `phone_hmac` only enforces uniqueness within one key. During/after rotation, the same normalized phone can acquire a different HMAC and create a second account. The same flaw lets an administrator-deleted phone bypass a “permanent” ban after the ban's key is retired. Merely storing `key_version` does not solve lookup or uniqueness.

**Required architecture fix:** Specify the rotation invariant before selecting a KMS product. At minimum:

- Exactly one canonical lookup-key version is writable at a time.
- Lookup/registration checks all non-retired versions or uses a stable, separately governed identity digest.
- Rotation backfills credentials and ban-list rows transactionally/online with collision detection before retiring the old key.
- A key cannot be retired while rows using it remain, and permanent ban evidence must remain checkable after rotation.
- Registration and phone change serialize on the normalized phone identity across versions.

Also distinguish cryptographic erasure keys from lookup keys; deleting ciphertext keys must not silently disable the permanent-ban control.

**Disposition:** **Autofix the rotation invariant; provider/product can remain Deferred.**

### C4 — Deletion is not complete or recoverable because there is no data-retention matrix or restore-time erasure ledger

**Affected:** AD-5, AD-6, AD-9, AD-17; backups; all account-linked tables
**Why this matters:** The spine explicitly handles phone/profile/unreceived posts/push/avatar and retained message bodies, but is silent about consent acceptances, security events, coin wallets/ledger, received post payload, media embedded in retained chat, idempotency keys, outbox payloads, notification tokens/events, IP/install fingerprints, admin audit links, and analytics/log exports. Independent modules can therefore retain or erase incompatible subsets. In addition, “backup naturally expires” and “禁止恢复已删除用户” is a policy statement, not an enforceable recovery mechanism: restoring a pre-deletion backup can bring an account and its PII back online.

**Required architecture fix:** Add a dataset-level deletion/retention contract with one of: erase, tombstone/anonymize, retain for counterpart, retain for a defined legal/security period. Each retained class needs purpose, fields, access boundary, and expiry. Then bind disaster recovery:

- Keep a minimal, access-controlled erasure journal/tombstone stream outside the ordinary restore point (or otherwise guaranteed newer than the restored backup).
- Every restore into any online/test environment must replay all erasures and admin bans newer than the snapshot before serving traffic.
- Define backup/PITR/log retention windows and prevent restored PII from feeding push, SMS, analytics, or search while replay is pending.
- Test this as a restore drill, not only a deletion-worker test.

**Disposition:** **Discuss retention obligations, then add a deletion matrix and recovery invariant.**

## High findings

### H1 — Existing Socket.IO connections may outlive “immediate” session invalidation

**Affected:** AD-3, AD-7, authorization convention
AD-3 says version mismatch is rejected immediately, but the spine does not state whether `authorizeSession` runs only at handshake or on every privileged event. A socket authenticated before login-on-new-device/logout/deletion can remain connected and send events unless it is actively disconnected or revalidated. The outbox mentions “实时失效通知” but does not bind delivery semantics.

**Fix:** Require either per-event version/status authorization or a reliable invalidation fan-out plus bounded periodic revalidation; sensitive mutations should still verify current state in PostgreSQL. Define the maximum revocation window and fail-safe behavior when invalidation delivery is delayed.

### H2 — OTP “hash” is unsafe for a six-digit secret unless keyed

**Affected:** AD-8
A six-digit OTP has only one million possibilities. An ordinary unsalted/fast hash in a Redis snapshot or diagnostic dump is trivially brute-forced. “只以哈希” does not bind a safe construction.

**Fix:** Require a keyed MAC using an OTP-specific rotating secret (including purpose/phone HMAC/nonce in the MAC input), constant-time comparison, and strict log exclusion. Keep TTL/attempt limits as already specified.

### H3 — JWT verification and key rotation are not specified enough for independent HTTP and Socket.IO adapters

**Affected:** AD-7, shared authorizer, key convention
Token duration is fixed, but accepted algorithm(s), issuer, audience, key IDs, claim schema, clock skew, and signing-key rotation overlap are not. HTTP and Socket.IO implementations can diverge, or library defaults can accidentally admit unintended algorithms/audiences.

**Fix:** Bind an allowlisted asymmetric algorithm, `iss`/`aud`, required claims (`sub`, `session_version`, `iat`, `exp`, `jti` as applicable), `kid`-based rotation, overlap/revocation procedure, and shared verifier implementation. Never trust algorithm from the token header without an allowlist.

### H4 — Admin deletion lacks an authorization/abuse-control boundary

**Affected:** AD-9, ADMIN tables, HTTP seed
Admin deletion is irreversible, has no cooling period, and permanently bans a phone, yet the spine defines neither its API boundary nor strong admin authentication/authorization, reason code/evidence reference, step-up authentication, or protection from a compromised admin session. “写管理员审计” is necessary but not sufficient.

**Fix:** Define a separate admin adapter/principal, least-privilege role, step-up authentication for irreversible deletion, immutable reason/evidence reference, request idempotency, and alerting. If dual approval is intentionally out of P0, state that explicitly rather than leaving implementations to choose.

### H5 — “No public account ID” conflicts with an account-level client-visible `public_uuid`

**Affected:** AD-11, `accounts.public_uuid`, ID convention
The structural seed gives every account a `public_uuid` and says all client-visible resources use UUID. A stable account-level UUID returned across conversations is effectively a shareable/correlatable account ID even if the UI does not label it. This weakens the adopted “没有公开账号 ID” intent.

**Fix:** Remove `accounts.public_uuid` from public DTOs and use conversation-scoped participant references or server-resolved conversation IDs. If a stable UUID must exist internally, rename and explicitly prohibit client exposure, logging to analytics, deep links, and cross-conversation correlation.

### H6 — Redis/SMS failure posture is undefined

**Affected:** AD-12, AD-13, Deployment & Operations
If Redis is unavailable, one implementation may fail open and send SMS without rate limits while another fails closed. The first permits costly SMS abuse during outages. Likewise, retrying an ambiguous Aliyun timeout needs a deterministic ledger transition to avoid duplicate sends.

**Fix:** Require fail-closed behavior for OTP issuance whenever atomic rate limiting/idempotency cannot be established; define `sms_request_id` states (`reserved`, `submitted`, `accepted/failed/unknown`) and reconciliation rules for ambiguous provider responses.

## Medium findings

### M1 — Deletion completion condition treats avatar deletion enqueue as completion

AD-17 allows `deleted_at` after the avatar deletion task is merely queued, not after object deletion is confirmed. If `deleted_at` means privacy purge complete, this is false. Either rename it as logical deletion and track `purge_completed_at`, or require verified object deletion before purge completion. The user-facing account can become unavailable immediately, but operational completion must remain observable.

### M2 — Phone-change ticket binding and endpoint state machine are incomplete

The text requires verifying current and new numbers, but the HTTP seed has request endpoints without explicit verify transitions. Bind both OTP proofs to the same `account_id`, current `session_version`, installation instance, intended new-phone HMAC, purpose, expiry and nonce; consume them in the final PG transaction. A login OTP must never be substitutable for a phone-change proof.

### M3 — AD-16's wallet scope can conflict with the existing wallet owner

AD-16 binds WALLET and registration creates the wallet/initial ledger entry, but the title says account writes have one owner. Clarify that `AccountService` owns only wallet creation and initial grant within registration; subsequent coin spending/earning remains owned by the wallet/ledger service. Otherwise later builders may route all coin writes through AccountService or create a second wallet writer.

### M4 — User-visible profile validation is not bound

The accepted product constraint says nickname supports text and emoji, not image/audio content. The spine states random generation and duplicates but not server-side normalization, length, control/bidi character handling, or media rejection. Add a small profile-input contract or explicitly defer it to the profile capability spec; client-only validation is insufficient.

### M5 — Agreement evidence “source” may expand collection unnecessarily

AD-10 says record source but does not define it. Implementers may store IP/device identifiers indefinitely. Define source as the minimum needed (for example app platform/version and flow), and place any IP/device evidence under the retention matrix. Consent records should be append-only and versioned, while post-deletion retention must be explicitly decided.

### M6 — Refresh-token retry semantics can self-revoke legitimate users

Strict reuse detection is secure, but mobile retries can replay the just-rotated token after a lost response and trigger account-wide revocation. Bind atomic compare-and-swap rotation and decide whether an idempotent refresh retry window/result cache is allowed. Whatever choice is made must be consistent across replicas and must not permit two descendant tokens.

## Low / editorial findings

- Name the exact npm package for “Aliyun Dysmsapi SDK 4.6.0” and record a verification date or lockfile source; “SDK” alone is not a reproducible dependency identity.
- Specify whether managed PostgreSQL/Redis/Object Storage are deployed in one jurisdiction/region and require TLS/in-transit encryption. This can be a deployment spine if intentionally outside the feature spine, but the dependency boundary should state the requirement.
- State that logs, traces, crash reports and analytics apply field-level redaction before export; application log conventions alone do not control third-party telemetry.
- The `PHONE_BANLIST ||--o{ ADMIN_AUDIT_LOGS` ER direction is semantically unclear. Prefer an explicit audit/deletion-action entity so retention and referential behavior survive account purge.
- Define database FK behavior for tombstones. Cascade delete must be prohibited on counterpart-retained messages/conversation participants; erasure should use explicit transforms rather than broad cascades.

## What is already strong

- The modular-monolith plus hexagonal ports is proportionate to a 10k-user target and avoids premature service decomposition.
- PostgreSQL as the sole durable account source of truth, Redis only for ephemeral controls, and outbox-driven external effects are sound foundations.
- Single-session behavior, short Access JWT, opaque rotating Refresh Token, SecureStore, and reuse detection form a coherent session model.
- Phone ciphertext and lookup digest are separated, credentials have key versions, and sensitive values are excluded from logs.
- Production demo-backdoor startup failure and empty-production-database policy are clear and testable.
- The migration sequence preserves brownfield compatibility and explicitly covers both empty production and populated development databases.
- Deployment/operations includes horizontal scale, shared Redis, worker leasing, alerts, and backup constraints; it is not a domain-only draft.
- The capability map provides good traceability from accepted product decisions to architecture rules.

## Required gate outcome

Before final status, the parent should resolve or bind C1–C4 and H1–H6. C1, C3, H1, H2, H5 and H6 are clear architecture autofixes. C2 and C4 require selecting a durable protocol/retention policy. H3 and H4 require explicit security policy decisions. Medium items can be fixed directly or moved to Deferred with an owner and revisit condition.

**Mechanical lint:** PASS (`total_findings: 0`).
**Semantic gate:** FAIL pending critical/high corrections.

---

# Final Recheck — 2026-08-06

**Recheck verdict:** **CHANGES REQUIRED** — the revision closes most prior findings, but one critical recovery-integrity seam and four high findings remain. No unrelated new critical/high regression was introduced.

## Closure status of prior highest-value findings

| Prior finding | Status | Recheck evidence |
| --- | --- | --- |
| C1 cancellation races purge | **Closed** | AD-17 now makes cancellation and worker claim lock the same row, defines `scheduled → executing` as the irreversible gate, and separates AccountService request/cancel writes from worker cleanup writes. |
| C2 Redis ticket vs PG transaction | **Partially closed** | AD-14 moves registration intent and one-time consumption into PostgreSQL and consumes it in the account-creation transaction. Phone-change and recovery tickets are still only generically described and retain the original cross-store ambiguity. |
| C3 HMAC rotation breaks uniqueness/ban | **Closed** | AD-8 now binds readable-key overlap, backfill, cross-version duplicate/ban checks, one active write version, atomic cutover, and delayed retirement. |
| C4 deletion classification and restore erasure | **Partially closed** | A retention matrix, 30-day backup limit, and pre-traffic deletion-ledger replay were added. The ledger's durable write/replication boundary is unspecified, and several account-linked datasets remain unclassified. |
| H1 stale Socket.IO authorization | **Closed** | AD-3 and the authorization convention now require validation on every Socket.IO event; revocation broadcast is only an accelerator. |
| H2 low-entropy OTP ordinary hash | **Open — High** | AD-8 still says only “哈希”; it does not require keyed MAC/pepper despite a six-digit search space. |
| H3 JWT verification divergence | **Closed** | AD-7 now fixes RS256, issuer, audience, type, required claims, `kid`, and old-key overlap through token expiry. |
| H4 admin deletion authorization | **Closed** | AD-19 adds a separate admin session, permission, recent reauthentication, target confirmation, idempotency, and attributable audit. |
| H5 public UUID contradicts no public account ID | **Open — High** | AD-11 and the ID convention still permit client-visible cross-resource UUIDs, while `accounts.public_uuid` remains in the data model and migration. |
| H6 Redis/SMS outage posture | **Closed** | AD-13 is fail-closed; AD-12 defines provider dispatch ownership and at-most-once handling for ambiguous outcomes. |

## Remaining critical

### RC1 — Deletion ledger is not durably coupled to deletion, so restore can still resurrect users

The new operations rule says a separately stored deletion ledger is replayed before traffic opens, but does not define how each committed deletion becomes durable in that separate ledger or how restore verifies it has caught up. A crash after online deletion commits but before ledger export creates exactly the unrecorded interval that can resurrect the account from a backup.

**Required closure:** bind one enforceable protocol, for example a transactional PG deletion/outbox record streamed to an append-only external erasure journal with acknowledged sequence/watermark. A restored environment must remain sealed until the journal's durable watermark is at least the production deletion commit watermark for the restore cutoff, then replay erasures and bans idempotently. Define journal retention (at least backup lifetime plus safety margin), minimal non-PII identifiers, access control, and a restore-drill assertion. “Load a ledger first” alone is not a recovery guarantee.

## Remaining high

### RH1 — Phone-change and recovery tickets still lack a durable one-time transaction protocol

Registration is fixed via `registration_intent`, but `/phone-change/*` and deletion recovery still use generic tickets/OTP. The statement that all tickets are one-time does not say where their nonce is durably claimed or how it is coupled to the PostgreSQL state change. Bind a PG intent/claim record for each sensitive flow (or one generic `auth_intents` table), including purpose, `account_id`, current `session_version`, old/new phone HMAC where applicable, expiry, consumed time and idempotency result. Consume it in the same transaction as phone change or cancellation.

### RH2 — Six-digit OTP storage still permits offline brute force

AD-8 must require a keyed MAC, not an unspecified hash. Use an OTP-specific secret and bind the MAC input to purpose, phone HMAC, nonce and code; compare in constant time. TTL and five-attempt limits do not protect a leaked Redis snapshot from offline enumeration.

### RH3 — Stable `accounts.public_uuid` remains a de facto public account ID

The adopted product rule says there is no public/shareable account ID, but the structural seed still stores `accounts.public_uuid`, migration backfills it, and the ID convention exposes UUIDs for client-visible resources. Remove account-level UUID from public DTOs and use conversation/resource-scoped identifiers. If the UUID remains internal, rename it and explicitly prohibit client exposure, deep links, analytics export and cross-conversation correlation.

### RH4 — Retention matrix still leaves important account-linked data undefined

The new matrix does not decide treatment for coin wallet/ledger, consent acceptances, idempotency records, received treehole payloads, retained chat-image objects, notification delivery records, application logs/traces/analytics, or account references inside admin/security evidence. These omissions let independent modules implement conflicting erasure behavior. Add each class with erase/anonymize/retain purpose, fields, access boundary and exact expiry; explicitly prohibit FK cascades that would remove counterpart-retained messages.

## New critical/high regressions

None observed. The remaining issues are unresolved portions of prior C2/C4/H2/H5 rather than regressions introduced by the repair.

**Final recheck semantic gate:** **FAIL — 1 critical and 4 high findings remain.**

---

# Final Recheck 2 — 2026-08-06

**Verdict:** **CHANGES REQUIRED — 1 Critical remains; 0 High remain.**

## Remaining critical/high only

### Critical — A committed logical deletion can still be absent from the independent deletion ledger

The revision adds a separate version-locked, cross-AZ ledger, replay-before-traffic, a watermark check, and requires ledger acknowledgement before **physical cleanup**. This closes retention classification and replay procedure, but it does not close the crash window between the PostgreSQL deletion transaction and the outbox worker's external ledger acknowledgement.

If `accounts.status=deleted` and its outbox commit after the latest recoverable backup, then the primary database is catastrophically lost before the worker persists the ledger entry, restoring that backup contains neither the deletion nor the outbox entry. There is therefore no ledger fact to replay and the account can return as active. Waiting for ledger durability only before physical purge does not protect the logical deletion itself.

**Required closure:** define the independent ledger as part of the deletion acceptance boundary. Before an account is reported/treated as permanently deleted, its deletion intent must be durably acknowledged by the independent journal. A safe saga is: reserve a generation and persist journal intent first; transactionally mark the account deleted only for that acknowledged generation; then append/confirm completion. Stale journal intents must be harmless through generation/status checks. Alternatively bind a synchronous zero-RPO replicated deletion journal with a formally defined commit/watermark protocol. Restore remains sealed until it replays through the last externally acknowledged deletion generation.

## Closed since previous recheck

- PostgreSQL operation intents now cover registration, phone change and deletion recovery.
- OTP storage now uses purpose/phone/nonce-bound keyed HMAC-SHA-256.
- Global public account UUID was removed; user targeting is conversation-scoped.
- The retention matrix now classifies wallets, consents, posts/drafts, retained text/image messages, security events, logs/metrics, audit/ban data, outbox and backups.

**New critical/high regressions:** none.

---

# Final Critical Closure Check — 2026-08-06

**Verdict: PASS**

The last critical recovery-integrity finding is closed:

- AD-17 now fixes the irreversible order as `ledger confirmed → primary DB deleted → physical purge`.
- A ledger command is signed, independently persisted and acknowledged before the primary database may represent permanent deletion.
- If ledger persistence succeeds but the primary transaction fails, the reconciliation worker treats the ledger as authoritative and completes deletion.
- The administrator API returns success only after both ledger durability and the primary deletion transaction are confirmed.
- Restore remains sealed until the independent ledger is replayed and its watermark reconciled.
- Generation-bound commands make stale or duplicate replay idempotent and prevent deletion from being inferred only from a possibly older database backup.

No critical/high issue remains from this review lens.
