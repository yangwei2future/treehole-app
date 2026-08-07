# Current Technology & Brownfield Compatibility Review

**Target:** `ARCHITECTURE-SPINE.md`
**Review date:** 2026-08-06
**Lens:** named technology/version validity, official-documentation fit, and compatibility with the current treehole-app codebase
**Verdict:** **NEEDS REVISION**

The core direction is technically sound: Expo 57 + React Native 0.86, Express 5, Socket.IO 4, PostgreSQL, Redis-backed OTP/rate limiting, Aliyun SMS V2, short JWT access tokens, opaque rotating refresh tokens, and Expo SecureStore form a coherent implementation path. The spine is not yet safe as a build substrate because its brownfield migration path leaves the identity/FK cutover unresolved, its SMS idempotency wording promises more than the provider can guarantee, and several operational/security details are either over-pinned or ambiguous.

## Evidence checked

### Current repository reality

- Root `package.json` currently pins/ranges: Expo `~57.0.10`, React Native `0.86.2`, React `19.2.3`, Express `^5.2.1`, Socket.IO/client `^4.8.3`, `pg` `^8.22.0`, `jsonwebtoken` `^9.0.3`, SecureStore `~57.0.1`; Node engine is `>=22.13`.
- `server/package.json` currently has Express `5.2.1`, `pg` `8.22.0`, and `jsonwebtoken` `9.0.3`, but **does not yet include Redis or the Aliyun SMS SDK**.
- The local runtime is Node `22.22.0`; local Redis is `8.2.1`; local `psql` client is PostgreSQL `14.19`.
- The existing database identity root is `app_users(id bigint)`. Posts, invitations, conversations, messages, blocks, reports, idempotency records, unread state and push tokens all reference it.
- Existing auth signs a seven-day JWT containing the global runtime `epoch`; HTTP and Socket.IO independently verify the epoch plus `app_users.account_status`.
- Existing lifecycle has `app_users.account_status IN ('active','suspended')`, and admin resolution actively writes `suspended`.
- Existing public/service queries expose internal numeric IDs in several DTO paths. This conflicts with AD-11 until explicit DTO/cursor/API migration is complete.
- Current profile/avatar persistence and deletion side effects are performed directly from the service layer; there is no outbox/worker infrastructure yet.

### Official/current-source verification

- Expo SDK 57 officially targets React Native 0.86, React 19.2.3, React Native Web 0.21, and requires Node 22.13.x or newer: <https://docs.expo.dev/versions/latest/>.
- Expo SecureStore is appropriate for token material, but iOS Keychain values may persist across uninstall/reinstall; it must not be treated as the source of session validity: <https://docs.expo.dev/versions/v57.0.0/sdk/securestore/>.
- Node 22 remains an LTS line, but `22.22.0` is no longer the latest patched 22.x release as of this review. Official releases show later security updates: <https://nodejs.org/en/about/previous-releases> and <https://nodejs.org/en/blog/release/v22.23.0>.
- Express 5 requires Node 18+ and has documented behavioral changes; the existing Node floor satisfies it: <https://expressjs.com/en/guide/migrating-5/>.
- Redis documents Lua/EVAL as an atomic way to implement distributed rate-limit read/decide/update, supporting AD-13: <https://redis.io/docs/latest/develop/use-cases/rate-limiter/>.
- Aliyun officially recommends its V2 SMS SDK, identifies domestic SMS as Dysmsapi `2017-05-25`, and requires backend integration: <https://help.aliyun.com/zh/sms/getting-started/use-sms-api/> and <https://help.aliyun.com/zh/sms/developer-reference/api-dysmsapi-2017-05-25-sendsms>.
- The current npm releases resolve to `@alicloud/dysmsapi20170525@4.6.0` and `redis@6.2.0`; these are proposed dependencies, not present brownfield facts.
- `jsonwebtoken` supports expiry and explicit verification constraints, but decoded claims remain untrusted input; the spine should bind issuer/audience/algorithm validation: <https://github.com/auth0/node-jsonwebtoken/blob/master/README.md>.
- PostgreSQL table/column renames are supported, while many ALTER operations can take strong locks; this matters for the `app_users` cutover: <https://www.postgresql.org/docs/current/sql-altertable.html>.

## Highest-value findings

### 1. BLOCKER — `accounts` introduction has no viable FK-preserving brownfield cutover

AD-1 and Structural Seed establish a new `accounts` identity root, while Migration Sequence step 1 says to add `accounts.session_version/status/public_uuid`. The current application has no `accounts` table: `app_users` is the referenced principal for nearly every business table. Creating a parallel `accounts` table and backfilling it does not automatically move those foreign keys, nor does the document say whether existing `app_users.id` values become `accounts.id`, whether `app_users` is renamed, or whether every child FK is rewritten.

This ambiguity allows incompatible implementations and can break identity ownership, cascades, or historical messages.

**Required correction:** choose and state one cutover invariant. The lowest-risk option is generally to **evolve/rename `app_users` into `accounts` while preserving its bigint primary keys and all existing FK identities**, then extract public fields into `community_profiles` using the same ID. If a parallel-table migration is intentionally chosen, list the dual-write/backfill/FK-validation/cutover sequence and its rollback boundary. Also specify how the current `suspended` rows and admin code transition to AD-9's lifecycle.

### 2. HIGH — AD-12's “idempotent ledger” cannot make Aliyun SendSms idempotent

Aliyun SendSms exposes `OutId` as an external extension field, but the official contract does not state that it deduplicates requests. Persisting `sms_request_id` before sending prevents ordinary duplicate business requests, but it does not close the crash window where Aliyun accepts the SMS and the worker dies before recording success. An automatic retry may send the same OTP twice.

**Required correction:** replace the implied exactly-once guarantee with an explicit delivery policy. For example: one durable send attempt per OTP challenge; no blind retry after an ambiguous timeout; record provider `BizId` when available; permit the user to request a newly generated challenge only after cooldown. If automatic retries remain, explicitly accept possible duplicate delivery and ensure repeated messages carry the same still-valid OTP. `OutId` may be used for tracing, not claimed as a deduplication key.

### 3. HIGH — Stack versions mix installed facts, local choices, and future production requirements

Expo/RN/Express/Socket.IO/pg/jsonwebtoken/SecureStore versions match the repository. Redis `8.2.1`, node-redis `6.2.0`, and Aliyun SDK `4.6.0` are not currently installed server dependencies. Node `22.22.0` matches the local machine but is not the latest patched Node 22 release and the repository only requires `>=22.13`. PostgreSQL server version is not stated at all; the local output only verifies a 14.19 client.

**Required correction:** split the table into **Current locked dependencies**, **New dependencies to add**, and **Runtime compatibility floors**. Do not bind production to Node `22.22.0`; require a currently patched Node 22 LTS release compatible with Expo's `>=22.13` floor, or lock an updated exact image digest in deployment configuration. State a PostgreSQL server minimum after checking the actual deployment target. Redis 8.2 is valid locally, but the architecture only needs a supported Redis version with TTL and scripting; exact managed version belongs in deployment seed unless a Redis 8-only feature is selected.

### 4. HIGH — JWT validation and SecureStore lifecycle need tighter invariants

AD-7 correctly separates a short JWT access token from an opaque rotating refresh token and correctly places client secrets in SecureStore. It does not bind JWT `alg`, `iss`, `aud`, token type, or key/version (`kid`) checks. The current code simply verifies with one secret and accepts a global epoch claim. Also, iOS SecureStore data may survive uninstall/reinstall, so reinstall cannot be treated as logout.

**Required correction:** define the access-token claim/verification contract: explicit allowed algorithm, issuer, audience, subject/account ID, `session_version`, `iat`, `exp`, token type, and key identifier/rotation behavior. State that PostgreSQL session state is authoritative and every restored SecureStore token still undergoes server validation. Clarify that refresh-token reuse detection is transactional: compare-and-rotate under a row lock, and only classify reuse after distinguishing concurrent duplicate refresh from a legitimate current token.

### 5. HIGH — Key rotation and Redis outage behavior are unresolved security properties

AD-8/AD-9 require versioned phone HMACs and a permanent phone banlist, while key choice/rotation is deferred. Once an administratively deleted user's decryptable phone ciphertext is removed, a future HMAC-key rotation cannot derive a new lookup value from the old banlist record. A single lookup against only the newest HMAC key could therefore allow a permanently banned phone to re-register. Separately, the spine does not decide whether OTP verification and SMS rate limiting fail open or fail closed during Redis failure; different instances could choose incompatibly.

**Required correction:** require lookup against all active HMAC key versions and define a safe re-key process before discarding plaintext/ciphertext access, or retain a separately protected stable ban fingerprint expressly for abuse prevention. Make OTP request/verification and registration-ticket consumption fail closed when Redis is unavailable; return a retryable service error and do not send SMS if atomic limits cannot be committed.

## Additional findings

### Brownfield lifecycle deletion is internally tense

AD-9 says administrator judgment “immediately permanently deletes,” while AD-17 only sets `deleted_at` after asynchronous avatar deletion has been enqueued and all logical cleanup steps complete. These can coexist only if “immediate” means immediate session revocation/business denial plus asynchronous irreversible purge. State that explicitly. Also include migration of existing `suspended` rows and removal/replacement of current `ACCOUNT_SUSPENDED` branches; otherwise code and schema retain a fourth lifecycle meaning.

### `AccountService` ownership conflicts with worker mutation wording

AD-16 calls `AccountService` the sole write entry for account/session/consent state, but AD-17 assigns deletion state mutation to a worker. Define the worker as invoking an Account application command/transaction owner rather than writing repositories ad hoc, or narrow AD-16 to “all state transitions use account application commands.”

### Registration ticket implementation is underspecified

AD-14 says the server “signs” a ten-minute, one-time ticket, while Consistency Conventions place tickets in Redis. A stateless signed JWT cannot be intrinsically one-time. Choose an opaque 256-bit token whose hash/state is stored and atomically consumed in Redis, or a signed token with a Redis nonce-consumption record. Given the existing opaque refresh-token choice, an opaque registration ticket is simpler.

### Public-ID invariant needs an explicit API compatibility phase

AD-11 prohibits database numeric IDs in public APIs, but existing services and admin DTOs return multiple numeric user/resource identifiers. Merely generating `accounts.public_uuid` does not prevent leakage. Inventory every public DTO and websocket payload, add server-side lookup/authorization for UUIDs, and retain numeric IDs only inside the database/admin-internal boundary. Decide whether conversation/post/message IDs also require non-enumerable external IDs; the current phrase “all client-visible resources” says yes, while Structural Seed only adds `accounts.public_uuid`.

### Logout semantics are stronger than necessary but consistent with the adopted single-session rule

The logout endpoint increments `session_version`, revoking every access token and refresh token. This matches the accepted “one active session” model. The implementation must make the version bump and refresh-session revocation one PostgreSQL transaction and notify/disconnect existing Socket.IO connections; otherwise a connected socket may continue until its next authorization check.

### Redis atomicity statement is valid, but define the clock/window algorithm

Redis Lua provides the necessary atomicity. The specific limits combine cooldown, hourly and daily windows. Bind whether these are fixed windows or rolling/sliding windows and use Redis server time inside the script to prevent API-instance clock divergence. This is implementation-significant because the two algorithms produce observably different enforcement at boundaries.

### Production SMS in all environments is feasible but needs isolation guardrails

The user explicitly chose real Aliyun SMS for local/test/production. The stated separation of credentials/templates is directionally correct. Add an allowlist or a strict non-production daily spend cap so automated or accidental local calls cannot message arbitrary numbers. Unit tests should continue to use a port-level fake/stub even though deployed local/test environments use the real adapter; that is consistent with AD-12 and prevents nondeterministic test suites.

### PostgreSQL operational floor must be explicit

`FOR UPDATE SKIP LOCKED`, `timestamptz`, transactions and outbox tables are all well-established PostgreSQL capabilities and compatible with PostgreSQL 14. The spine should not imply that the local `psql` version proves the server version. Record the actual DB server version (`SHOW server_version`) and choose a supported production minimum; PostgreSQL 14 is near the end of its standard lifecycle compared with newer supported majors, so production selection should be deliberate.

## Technology-by-technology verdict

| Technology / claim | Verdict | Review note |
| --- | --- | --- |
| Expo SDK 57.0.10 | Supported | Matches repository; official SDK 57 family supports RN 0.86 and Node >=22.13. |
| React Native 0.86.2 / React 19.2.3 | Supported | Matches repository and Expo 57 family. |
| Node 22.22.0 | Revise pin | Valid local runtime and LTS family, but stale as an exact production pin; use patched 22.x policy or updated immutable image. |
| Express 5.2.1 | Supported | Installed and compatible with Node floor; code is already Express 5 brownfield. |
| Socket.IO 4.8.3 | Supported | Installed on client/root; server uses it through root resolution today. Prefer adding it explicitly to `server/package.json` to make server deployment ownership clear. |
| PostgreSQL + `pg` 8.22.0 | Supported with server-floor gap | Client is installed; SQL design is compatible with PostgreSQL 14+, but actual server/production versions are unspecified. |
| Redis 8.2.1 / node-redis 6.2.0 | Valid proposal, not current fact | Local Redis and npm current match; neither server dependency nor managed-production availability is established. |
| Aliyun Dysmsapi SDK 4.6.0 / API 2017-05-25 | Supported proposal | Version/API naming is correct for domestic SMS V2. Use exact package name `@alicloud/dysmsapi20170525`. Do not claim provider idempotency. |
| `jsonwebtoken` 9.0.3 | Supported with hardening | Installed; explicitly restrict algorithm/issuer/audience/type and define rotation. |
| Expo SecureStore 57.0.1 | Supported with lifecycle caveat | Appropriate for refresh token, but server remains authoritative and iOS reinstall persistence must be expected. |
| Modular monolith + hexagonal boundaries | Compatible direction | Requires staged extraction because current service/repository modules are broad and side effects are direct. |

## Gate conclusion

**NEEDS REVISION.** No selected technology is fundamentally unsuitable or obsolete, and the proposed stack can support the target account system. Before implementation, the spine must resolve the `app_users` → `accounts/community_profiles` identity migration, correct SMS idempotency semantics, distinguish present dependencies from proposed runtime choices, harden token verification, and bind HMAC-rotation/Redis-failure behavior. Those changes are architectural invariants, not implementation details.

---

## Final Recheck — 2026-08-06

**Verdict:** **NEEDS REVISION**

This recheck is intentionally limited to the five highest-value findings above and any newly introduced critical/high issue.

| Prior finding | Status | Recheck |
| --- | --- | --- |
| `app_users` → `accounts` brownfield cutover | **PARTIALLY CLOSED — HIGH remains** | Preserving the bigint PK and extracting `community_profiles` closes the identity/FK ambiguity. However, renaming `app_users` in one migration immediately breaks every currently deployed SQL statement that still names `app_users`; “兼容读写” is asserted but no compatibility view, coordinated maintenance deployment, or expand/contract sequence is bound. Existing `account_status='suspended'` rows and admin routes are also not assigned a deterministic migration to the three-state lifecycle. |
| Aliyun SendSms idempotency | **CLOSED** | AD-12 now correctly states that SendSms has no idempotency guarantee and adopts an explicit at-most-once dispatch policy with no retry after ambiguous completion. This is honest and implementable. |
| Current vs target versions | **PARTIALLY CLOSED — HIGH remains** | The Adoption column now distinguishes existing and target dependencies. The exact production pin remains Node `22.22.0`, although later Node 22 security releases exist as of the review date. Pinning a known-stale runtime image is not acceptable for a new production baseline. |
| JWT/SecureStore lifecycle | **PARTIALLY CLOSED — HIGH remains** | RS256, issuer, audience, token type, claims, `kid`, public-key retention and server-authoritative session validation are now bound. Refresh reuse detection still lacks the required transactional compare-and-rotate/row-lock rule, so two concurrent refresh requests can be misclassified as theft and revoke the account, or both succeed under a weak implementation. |
| HMAC rotation and Redis outage behavior | **CLOSED** | AD-8 binds staged dual-version lookup/backfill/cutover, including ban checks, and AD-13 explicitly fails OTP request/verification closed when Redis is unavailable. |

### Remaining HIGH corrections

1. **Make the table rename deployable.** Choose either: (a) a coordinated maintenance release that runs the rename and deploys all rewritten SQL atomically from the operator's perspective; or (b) an expand/contract path with an `app_users` compatibility view/adapter until every query is migrated. Explicitly map every existing `suspended` account to immediate admin-deletion processing (or another user-approved deterministic outcome) and remove the legacy status constraint/routes in a later migration.
2. **Replace Node `22.22.0`.** Pin the latest patched Node 22 LTS image available at build time (and its immutable image digest), with `>=22.13` as the Expo compatibility floor; alternatively update the exact version now and establish a security-patch update policy. Do not prescribe `22.22.0` for production.
3. **Bind refresh rotation concurrency.** Lock the sole active `refresh_sessions` row and compare/rotate/revoke it in one PostgreSQL transaction. Define a short idempotent grace/result-replay mechanism for the same client request, or state that only a token already committed as rotated and presented outside that mechanism is classified as reuse.

### Newly introduced critical/high findings

None. The revised RS256/key-rotation, registration-intent persistence, deletion locking, tombstone ownership and backup deletion-ledger additions do not introduce a new critical/high issue within this review lens.

---

## Final Directed Recheck — 2026-08-06

**Verdict: PASS**

No critical/high findings remain from the directed recheck.

- The `app_users` cutover now has a bounded maintenance window, preserves bigint identity/FKs, supplies an automatically updatable compatibility view for old SQL, defines the legacy `suspended` mapping, and removes the view only after the application cutover and validation.
- The production runtime target is now Node 24 Active LTS with an immutable image digest and a monthly patched-LTS update policy; local Node 22 is explicitly marked for upgrade before release. The named Node 24.18.1 release exists in the official archive. A newer patch can be selected by the stated update policy without changing the architecture invariant.
- Refresh rotation now locks the unique session row with `SELECT ... FOR UPDATE`, performs compare-and-rotate in one transaction, uses client single-flight plus a bounded `refresh_request_id` replay result, and limits theft classification to other reuse of a committed old token.

No new critical/high issue was introduced by these changes.
