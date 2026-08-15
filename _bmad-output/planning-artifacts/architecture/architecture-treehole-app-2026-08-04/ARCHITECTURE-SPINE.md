---
name: 'treehole-app interaction redesign'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'Layered modular monolith with vertical feature slices'
scope: 'Controlled prototype: session, discover, compose, invitation, messaging, profile and safety'
status: final
created: '2026-08-04'
updated: '2026-08-04'
binds: ['FR-1..FR-22', 'UJ-1..UJ-5']
sources:
  - ../../prds/prd-treehole-app-2026-08-04/prd.md
  - ../../ux-designs/ux-treehole-app-2026-08-04/DESIGN.md
  - ../../ux-designs/ux-treehole-app-2026-08-04/EXPERIENCE.md
  - ../../../project-context.md
companions: []
---

# Architecture Spine — treehole-app interaction redesign

## Design Paradigm

Layered modular monolith with vertical feature slices. Client screens compose feature hooks and shared UI; hooks depend on normalized services; services own transport. Server routes depend on business services; business services own transactions and depend on repositories; only repositories issue SQL.

```mermaid
flowchart LR
  Screens --> FeatureHooks
  Screens --> UIPrimitives
  FeatureHooks --> ClientServices
  ClientServices --> HttpTransport
  HttpTransport --> Routes
  Routes --> DomainServices
  DomainServices --> Repositories
  Repositories --> PostgreSQL
  SessionProvider --> Screens
  Theme --> UIPrimitives
```

## Invariants & Rules

### AD-1 — Single session authority [ADOPTED]

- **Binds:** FR-1–FR-3, FR-14, FR-19, all protected routes
- **Prevents:** screens persisting independent tokens, guessing current user, or choosing incompatible auth redirects
- **Rule:** `SessionProvider` solely owns token, current user, the server-reported required/accepted agreement versions and `restoring/authenticated/anonymous` state; token uses Expo SecureStore on native and session-scoped Web storage adapter, while drafts and a non-authoritative agreement display cache use AsyncStorage. Server rows `(user_id, agreement_version, accepted_at)` are authoritative, login/session bootstrap returns both versions, and a local value can never bypass SafetyGate. Screens consume session commands and never read/write auth storage directly.

### AD-2 — Stable route contract

- **Binds:** all UX surfaces and Web linking
- **Prevents:** full-object navigation params, divergent back stacks and unauthenticated deep-link leaks
- **Rule:** navigation passes only stable IDs; root guard redirects protected paths through Login/SafetyGate and resets auth boundaries; Web paths and redirect-back behavior match EXPERIENCE.md Route Contract.

### AD-3 — Normalized API boundary

- **Binds:** all client/server calls
- **Prevents:** each screen interpreting HTTP, JSON, 401 and business errors differently
- **Rule:** one transport returns data or throws `ApiError {status, code, message, fieldErrors, retryable}`; server envelope is `{code, data?, message?, field_errors?}` with 401 unauthenticated, 404 missing-or-unauthorized resource, 409 state conflict and 422 validation.

### AD-4 — Local feature state, narrow persistence

- **Binds:** Discover, Compose, PostDetail, Messages, Chat, Profile
- **Prevents:** a second global state owner and incompatible draft lifetime
- **Rule:** remote screen state lives in feature hooks; token never uses AsyncStorage. Agreement and keyed drafts use AsyncStorage; Compose drafts key by user, invitation drafts key by user + post, and clear only on success, explicit discard, logout or reset.

### AD-5 — Token-driven shared UI

- **Binds:** all screens and canonical components in DESIGN.md/EXPERIENCE.md
- **Prevents:** per-screen colors, spacing, async-state widgets and inaccessible control variants
- **Rule:** screens use `src/theme` numeric tokens and `src/components` primitives/compounds; the theme adapter computes scalable line height and min-height controls. No screen introduces raw brand colors or its own loading/error/empty component.

### AD-6 — App factory and server layers

- **Binds:** all Express endpoints and tests
- **Prevents:** route-level SQL, process-start side effects and untestable database ownership
- **Rule:** `createApp(deps)` returns Express without listening; `server.js` owns environment validation, pool and `listen`. Routes authenticate identity and validate syntax only; command/query services own domain authorization and transactions; repositories own parameterized SQL and never start transactions.

### AD-7 — Invitation transaction and idempotency

- **Binds:** FR-8, FR-10–FR-16, coins, slots and conversations
- **Prevents:** duplicate charge/refund, oversubscribed posts, duplicate invitations and orphan conversations
- **Rule:** `InvitationCommandService` is the only owner of create/accept/reject/cancel transitions; `BlockCommandService` owns block and delegates no nested command. Each command receives one injected UnitOfWork, locks affected user/post/invitation rows, and calls repositories with that transaction. Only `pending` can transition; `accepted` creates one conversation; non-accepted terminal states refund once and release once.

### AD-8 — Block is a terminal conversation boundary

- **Binds:** FR-16, Discover visibility, invitations and messages
- **Prevents:** unblock silently re-consenting users or inconsistent visibility across endpoints
- **Rule:** a block terminates pending invitations with refund, hides future discovery/invites and makes accepted conversations permanently read-only; unblock restores future visibility only, never the old conversation.

### AD-9 — Object authorization is repository-scoped

- **Binds:** FR-20 and every resource endpoint
- **Prevents:** authenticated users reading resources they do not own or participate in
- **Rule:** query services call user-scoped repository reads; command services authorize from locked domain rows, then may call internal transaction-scoped repository writes for affected users. Routes never pass owner/member authority from the body. Missing and unauthorized both map to not-found.

### AD-10 — Migrations are the database source of truth

- **Binds:** all persisted entities and clean-environment setup
- **Prevents:** manual schema drift and tests that only pass against one laptop database
- **Rule:** ordered SQL migrations are append-only and transactional where PostgreSQL allows; `migrate`, `seed` and `reset` commands are deterministic. Brownfield migration is additive: create v2 structures, backfill, verify counts/invariants, retain legacy tables/columns, then cut application reads/writes to v2; cleanup requires a later explicit migration. Startup never mutates schema.

### AD-11 — Cancellable, focus-aware reads

- **Binds:** Discover filters, Messages refresh, Chat polling and Profile sections
- **Prevents:** stale responses overwriting newer state and background polling after navigation
- **Rule:** remote data is not globally cached across screens. Feature hooks use AbortController or an active-generation token; focus always reloads the active surface, cleanup cancels it, and one in-flight request per local query key is allowed. Mutations update their local result and navigate/focus into a fresh query; refresh preserves prior data.

### AD-12 — Test seams mirror transaction seams

- **Binds:** all stories
- **Prevents:** UI-only verification missing data invariants or service tests depending on a running server
- **Rule:** Node `node:test` covers services/repositories with isolated database data; `jest-expo` + Testing Library covers user-visible component/screen behavior with injected transport/storage/timers; every vertical slice adds failure and duplicate-action tests.

### AD-13 — Environment and secret boundary

- **Binds:** client config, server config, controlled prototype deployment
- **Prevents:** localhost-only clients, client-bundled secrets and production fallback credentials
- **Rule:** client reads only static `process.env.EXPO_PUBLIC_API_URL`; server requires `DATABASE_URL`, `JWT_SECRET`, allowed origins and demo-mode flag. Missing production secrets fail startup; EXPO_PUBLIC variables never contain secrets. All database tools and tests use `DATABASE_URL`; Homebrew is convenience only, with PostgreSQL service containers allowed in CI.

### AD-14 — Privacy-safe diagnostics

- **Binds:** auth, messages, reports and all error handling
- **Prevents:** token/phone/chat leakage and inconsistent incident evidence
- **Rule:** logs use request IDs, route, stable error code and timing only; never log JWT, phone or message body. `ReportCommandService` fetches the target server-side and stores target type/id, reason, status, timestamps and a redacted snapshot capped at 500 characters; clients cannot submit evidence text.

### AD-15 — Canonical command ownership and Unit of Work

- **Binds:** every multi-entity write
- **Prevents:** nested transactions, two services mutating the same aggregate and partial commits
- **Rule:** one top-level command service owns each operation: `PostCommandService` (publish + extra-slot charge), `InvitationCommandService` (invite lifecycle), `InvitationExpiryService` (bounded expiry), `BlockCommandService` (block + pending termination), `CoinRefreshService` (daily top-up), `AgreementCommandService` (versioned acceptance), `ProfileCommandService` (versioned update), `MessageCommandService` (send), `ReportCommandService` (report). A command opens exactly one UnitOfWork and never calls another command service; shared rules are pure functions or repositories receiving the same transaction.

### AD-16 — Ledger and invitation rows are the data truth

- **Binds:** coins, post capacity, invitation and conversation status
- **Prevents:** `users.coins`, counters and ledger/event rows drifting
- **Rule:** coin balance is `SUM(coin_ledger.amount)`; no mutable balance column. Occupied post slots are counted from `pending|accepted` invitations; no mutable `fished_count`. Invitation row is the lifecycle truth and `conversations.invitation_id` is unique. User/post rows are lock anchors, not duplicate counters.

### AD-17 — Idempotency is a replay protocol

- **Binds:** publish, invitation commands, message send, coin refresh and report create
- **Prevents:** same key with different payload, double mutation and inconsistent retry responses
- **Rule:** every externally triggered command carries `Idempotency-Key`, except `ProfileCommandService`, which requires `If-Match` against a profile version and is naturally safe to retry with the same version. Stable operation constants (`post.publish.v1`, `invitation.create.v1`, `invitation.transition.v1`, `block.set.v1`, `agreement.accept.v1`, `message.send.v1`, `coin.refresh.v1`, `report.create.v1`) scope actor + operation + key. The server stores canonical request hash and committed status/body in `idempotency_keys`; same hash waits for or replays that result, different hash returns 409. Validation failures before a key claim are not stored; committed domain conflicts are stored. Key claim and domain write share the UnitOfWork, so a crash after commit still replays. Cleanup after 24 hours never removes domain uniqueness constraints.

### AD-18 — Invitation expiry has one clock and owner

- **Binds:** pending invitations, refunds and slot release
- **Prevents:** every endpoint computing time differently or expired reservations persisting forever
- **Rule:** `InvitationExpiryService` owns `expireDue(clock.now())`; each bounded `FOR UPDATE SKIP LOCKED` item transitions and refunds in its own UnitOfWork using unique ledger event `invitation_refund:<invitation_id>`. Messages/PostDetail and capacity reads invoke it first. `InvitationCommandService.create` expires due rows for its target post inside the create UnitOfWork through a shared repository rule, not by nesting the expiry command. `npm run expire-invitations` runs bounded batches of the same service. Clock is injected in tests. Public deployment must schedule the command; controlled prototype guarantees lazy expiry on every capacity-sensitive path.

### AD-19 — Stable DTO and cursor contract

- **Binds:** posts, invitations, conversations, messages and ledger lists
- **Prevents:** each endpoint inventing entity fields, pagination and client refresh semantics
- **Rule:** versioned route schemas and JSON contract fixtures under `server/src/contracts` are the DTO authority used by server and client tests. API success data uses explicit DTO mappers; normal lists return `{items, next_cursor}` with opaque exclusive `(timestamp,id)` cursor in deterministic descending order and `next_cursor:null` at the end. Discover `random` is a stable bounded batch whose opaque cursor carries a server-issued seed plus exclusive `(rank,id)`; the same seed has no gaps/duplicates. DTO IDs are strings, dates ISO 8601, and no `SELECT *` row crosses the repository boundary.

### AD-20 — Daily coin top-up is one permanent business event

- **Binds:** FR-18, profile balance and ledger
- **Prevents:** two devices granting twice, timezone disagreement and accumulating/resetting implementations
- **Rule:** server derives `business_date` in `Asia/Shanghai`; FREE/L1/L2 allowance is 3/10/25 and refresh appends `max(0, allowance - current_balance)` without negative adjustment. A ledger row, including a zero amount row, has unique `(user_id, event_type='daily_refresh', business_date)`; concurrent uniqueness conflict returns the already-computed balance. Balance remains the sum of all ledger rows.

### AD-21 — Prototype abuse and content governance have shared owners

- **Binds:** FR-22, login, publish, invite, message, report and all content reads
- **Prevents:** route-local limiter policy and hidden/removed content leaking through another query
- **Rule:** `rateLimit` middleware owns fixed-window operation buckets and stable `429 RATE_LIMITED`; authenticated operations key by actor and login keys by normalized IP with Express `trust proxy=false` in the controlled prototype. `ContentGuard` owns input length/type checks and returns typed validation errors. Content state is `active|hidden|removed`; prototype writes become `active` only after synchronous validation, repositories expose only `active` content to ordinary discovery/message DTOs, and hidden/removed records remain safety-admin-only. Publishing guidance is a shared client component. Distributed limiting and moderation providers remain deferred until public-deployment design.

### AD-22 — Transactions, tests and runtime lifecycle are deterministic

- **Binds:** all commands, database tests and controlled-prototype operations
- **Prevents:** deadlock-shaped 500s, cross-test data collisions and starting against stale schema
- **Rule:** row locks order resource classes `user -> post -> invitation -> conversation`, with same-class IDs ascending; deadlock/serialization failures receive two bounded server retries then `503 RETRYABLE_CONFLICT`. Server database integration tests run serially through one shared harness: each fixture checks out one client, owns the outer begin/rollback, and injects a test UnitOfWork whose `withTransaction` joins that client rather than acquiring or committing another connection. Startup order is install → migrate → seed (demo only) → API; `/health` checks process and `/ready` checks required schema version. SIGTERM/SIGINT stop accepting requests and close the pool. Reset/seed require `DEMO_MODE=true`, explicit demo database naming, and rotate a persisted session epoch so prior JWTs fail.

### AD-23 — Safety evidence stays outside user contracts

- **Binds:** FR-20–FR-22 and reports
- **Prevents:** inconsistent redaction, ordinary users reading evidence and demo resets retaining sensitive snapshots
- **Rule:** one `redactReportSnapshot` function accepts only allowlisted target fields, removes phone/token/link-like identifiers and caps normalized text at 500 characters. Report evidence has no user-facing DTO or route and is accessible only to the safety-admin repository role; demo reset deletes reports/evidence. Public retention duration remains deferred until an operating region and policy owner exist.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Naming | React components/screens PascalCase; hooks `useX`; services/repositories camelCase; database/API fields snake_case only at boundary; routes use stable plural nouns. |
| IDs and dates | IDs serialize as strings at client boundary; PostgreSQL uses bigint; timestamps are UTC `timestamptz` and ISO 8601 over API. |
| API envelope | Success `{code:0,data}`; failure `{code,message,field_errors?}`; transport maps status + code to `ApiError`. |
| Mutation | Every write exposes `idle/pending/success/error`; UI disables duplicates; server idempotency and constraints remain authoritative. |
| Idempotency | Header `Idempotency-Key`; scope `actor:operation:key`; same hash replays, different hash is 409. |
| Data truth | Coin ledger sum is balance; invitation states determine occupied slots; conversation references one accepted invitation. |
| Errors | Expected domain errors are typed and safe; unexpected errors map to code `INTERNAL_ERROR` without database text. |
| Configuration | Client public config in Expo env; server secrets in ignored env; test config explicit; no silent default secrets. |
| Auth | JWT subject is user ID; token has expiry; acting user always comes from verified token, never request body. |

## Stack

| Name | Version |
| --- | --- |
| Node.js | >=22.13, reproducible baseline 22.13.1 |
| Expo SDK | 57.0.10 |
| React | 19.2.3 |
| React Native | 0.86.2 |
| React Native Web | 0.21.2 |
| React Navigation Native | 7.3.14 |
| React Navigation Native Stack | 7.18.6 |
| React Navigation Bottom Tabs | 7.18.14 |
| AsyncStorage | 2.2.0 |
| Expo SecureStore | 57.0.1 |
| Expo Crypto | 57.0.1 |
| Expo Font | 57.0.1 |
| Expo Vector Icons | 15.1.1 |
| Express | 5.2.1 |
| PostgreSQL | 16 |
| pg | 8.22.0 |
| jsonwebtoken | 9.0.3 |
| bcryptjs | 3.0.3 |
| jest-expo | 57.0.3 |
| React Native Testing Library | 14.0.1 |
| Jest | 29.7.0 |

The repository-root `package-lock.json` is the sole JavaScript dependency lock and install authority. `server/package.json` is metadata for the server entrypoint and must mirror its exact server dependency versions; contributors run `npm ci` only at repository root and CI rejects a nested lock. Package engines enforce the Node 22.13 minimum; `.nvmrc` selects the lowest officially supported patch to catch accidental use of newer APIs, and CI runs that exact baseline. `compose.yaml` pins PostgreSQL 16 with a health check, while an externally supplied `DATABASE_URL` is supported for CI/non-container environments.

## Structural Seed

```text
src/
  components/      # canonical primitives and compounds
  features/        # session, posts, invitations, conversations, profile, safety hooks/view-models
  navigation/      # root/auth/main route contract and linking
  screens/         # surface composition only
  services/        # transport, ApiError and resource clients
  session/         # SessionProvider and persisted session adapter
  theme/           # native numeric tokens and platform adapters
server/src/
  app.js            # createApp(deps)
  server.js         # env, pool, listen
  routes/           # validation/authorization adapters
  services/         # domain rules and transactions
  repositories/     # parameterized SQL
  db/               # pool-backed UnitOfWork and injected clock
  middleware/       # auth, errors, request IDs
server/migrations/  # ordered SQL source of truth
server/seeds/       # deterministic demo/reset data
tests/              # server integration helpers and fixtures
```

```mermaid
erDiagram
  USERS ||--o{ POSTS : authors
  USERS ||--o{ INVITATIONS : sends
  POSTS ||--o{ INVITATIONS : receives
  INVITATIONS ||--o| CONVERSATIONS : accepts_into
  CONVERSATIONS ||--|{ CONVERSATION_MEMBERS : has
  USERS ||--o{ CONVERSATION_MEMBERS : joins
  CONVERSATIONS ||--o{ MESSAGES : contains
  USERS ||--o{ MESSAGES : sends
  USERS ||--o{ COIN_LEDGER : owns
  USERS ||--o{ BLOCKS : creates
  USERS ||--o{ REPORTS : files
  USERS ||--o{ AGREEMENTS : accepts
  USERS ||--o{ IDEMPOTENCY_KEYS : scopes
```

```mermaid
flowchart TB
  subgraph Client[Expo clients]
    IOS[iOS]
    Android[Android]
    Web[Web]
  end
  Client -->|HTTPS / local LAN HTTP in demo| API[Express API]
  API --> DB[(PostgreSQL 16)]
  API --> Logs[privacy-safe stdout logs]
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| Session, Login, SafetyGate (FR-1–FR-3) | `session/`, navigation, auth routes | AD-1–AD-3, AD-13, AD-15, AD-17 |
| Discover and filters (FR-4–FR-6) | posts feature/screens/repository | AD-3, AD-5, AD-9, AD-11, AD-19, AD-21 |
| Compose and cost (FR-7–FR-9) | posts feature/service, coin ledger | AD-4, AD-5, AD-10, AD-15–AD-17 |
| Invitation lifecycle (FR-10–FR-12) | invitations feature/service/repository | AD-3, AD-7–AD-10, AD-15–AD-19, AD-22 |
| Messages and Chat (FR-13–FR-16) | conversations feature/service/repository | AD-2, AD-8, AD-9, AD-11, AD-17, AD-19, AD-21 |
| Profile and coins (FR-17–FR-19) | profile/coin ledger features and services | AD-1, AD-3, AD-9, AD-10, AD-15–AD-17, AD-19, AD-20 |
| Safety and consistency (FR-20–FR-22) | middleware, safety service, shared UI | AD-3, AD-5, AD-8, AD-9, AD-14, AD-21–AD-23 |

## Deferred

- Production hosting/provider, TLS termination and managed database — revisit before any non-local deployment.
- Moderation operations, SLA, account deletion and data-retention automation — hard gate before public registration/store submission.
- SMS provider, push notifications, payments, subscriptions and real-time WebSocket delivery — outside controlled prototype.
- Horizontal scaling, queues and caches — revisit only after measured load; current modular monolith remains the unit of deployment.
- Dark mode and complex motion — revisit after core accessibility and three-platform smoke pass.
