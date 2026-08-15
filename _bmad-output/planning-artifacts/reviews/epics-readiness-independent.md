---
reviewType: independent-implementation-readiness
status: hold
date: '2026-08-04'
source: ../epics.md
---

# Epics Implementation Readiness — Independent Recheck

## Gate verdict

**HOLD.** The two requested repairs are correct: Story 1.1 now only creates/rotates the persisted session epoch seam and Story 1.3 verifies old JWT rejection; Story 5.1 now establishes Profile before Story 5.3 adds the coin section and daily-refresh behavior. FR and UX traceability is complete, but five remaining High issues include four forward-dependency clusters and one story too large for a reliable single-agent implementation.

## Severity counts

- Critical: **0**
- High: **5**
- Medium: **2**
- Low: **1**

## Requested dependency repairs

### Story 1.1 → Story 1.3 session epoch — PASS

- Story 1.1 owns reset/seed safety and atomically rotates a persisted session epoch.
- Story 1.3, after the authentication seam exists, signs/validates JWT epoch and proves a pre-reset token returns 401.
- The direction is backward-only: 1.3 consumes 1.1. Story 1.1 no longer claims the later authenticate middleware behavior.

### Story 5.1 → Story 5.3 coin dependency — PASS

- Story 5.1 now owns Profile identity plus static help/safety/logout entry points; it does not require the future coin query.
- Story 5.3 explicitly starts from an existing Profile identity/help surface, then adds the independently loading coin summary and ledger section.
- Story 5.2 also correctly builds on 5.1's EditProfile entry. No Story 5.x forward dependency remains.

## Coverage checks

### Story inventory

- Epic 1: 5 stories
- Epic 2: 4 stories
- Epic 3: 4 stories
- Epic 4: 5 stories
- Epic 5: 4 stories
- **Total: 22 stories**

### FR coverage

All PRD requirements `FR1`–`FR22` have at least one owning story. No unknown FR IDs appear. Coverage is **22/22 (100%)**.

### UX coverage

All `UX-DR1`–`UX-DR25` have at least one explicit story reference. The six UX flows and 12 route surfaces have implementation paths across Epics 1–5. Coverage is **25/25 (100%)**.

## Critical findings

None.

## High findings

### 1. Story 1.3 depends on the later Story 1.5 rate-limit boundary

- **Evidence:** Story 1.3 requires Login to handle 429/rate-limited behavior. Story 1.5 later introduces the shared `rateLimit` middleware, actor/IP keying and `RATE_LIMITED` contract.
- **Why it blocks:** Story 1.3 cannot satisfy its own AC without either prematurely implementing Story 1.5's owner or creating a login-local limiter that Story 1.5 must replace. Both violate independent sequential completion.
- **Fix:** Move the shared rate-limit/error middleware foundation ahead of Story 1.3, or move the 429 end-to-end Login AC into a later story after the boundary exists. A representative probe-route test can establish the middleware without future business routes.

### 2. Story 1.5 requires future routes to prove “every v2 route” behavior

- **Evidence:** Story 1.5 AC says any v2 route must exhibit unified 401/404/409/422, authorization, SQL, limiter and governance behavior; most v2 resource routes do not exist until Epics 2–5.
- **Why it blocks:** The story is neither independently verifiable at position 1.5 nor finishable by one agent without implementing or later modifying every future route. It is a horizontal technical milestone presented as a completed user story.
- **Fix:** Narrow 1.5 to shared middleware/services/contracts verified by representative probe routes. Add a reusable contract-test suite; each later resource story must run that suite as its own AC. Do not claim future route compliance in 1.5.

### 3. Story 2.1's coin summary has no prior owning capability

- **Evidence:** Story 2.1 requires Discover to display a coin summary, but it only owns FR4/FR6. Ledger-backed balance first becomes necessary in Story 2.4, while the balance/refresh/read contract is explicitly owned by Story 5.3.
- **Why it blocks:** A builder must invent an untraced balance endpoint/schema, hard-code demo data, or implement later coin work early. That creates incompatible ledger ownership and makes 2.1 depend on 2.4/5.3.
- **Fix:** Either remove the coin summary from Story 2.1 until Story 5.3, or create a prior small ledger-balance foundation story that owns the read DTO and initial seeded balance; later mutation stories then extend it.

### 4. Story 2.2 navigates to the future Story 5.2 EditProfile surface

- **Evidence:** When city/gender is missing, Story 2.2 must provide an action to EditProfile; Story 5.2 later creates the versioned edit experience and its save behavior.
- **Why it blocks:** Epic 2 cannot be complete using only Epic 1 output, contrary to epic independence. The target route is not yet a usable product surface.
- **Fix:** Move the minimal EditProfile capability before Story 2.2, or change 2.2 to an inline explanation without navigation and add the link only when Story 5.2 lands.

### 5. Story 3.1/3.2 consume the expiry capability owned by later Story 3.4

- **Evidence:** Story 3.1 requires eligibility queries to run target-post expiry reconciliation; Story 3.2 requires invitation creation to expire old target invitations within its transaction. Story 3.4 later owns `InvitationExpiryService`, injected clock, bounded `SKIP LOCKED`, refund event and maintenance behavior.
- **Why it blocks:** Builders of 3.1 and 3.2 must implement part of 3.4 early or leave their ACs incomplete. The later story then duplicates or rewrites production-critical transaction code.
- **Fix:** Move Story 3.4 before 3.1/3.2 as an enabling, independently tested expiration/reconciliation slice, or split a small reconciliation primitive story before the eligibility/create stories and leave only scheduled/batch operation later.

## Medium findings

### 6. Story 1.1 is larger than a reliable single-agent story

- **Evidence:** It combines root dependency/runtime setup, PostgreSQL compose health, migration runner with advisory lock/checksum, seed/reset guards, session epoch, app health/readiness, environment failure, and the shared database integration-test UnitOfWork harness.
- **Risk:** These are related baseline concerns but span package/runtime, database tooling, server lifecycle, auth invalidation data and test infrastructure. A single agent can produce code, but review and failure diagnosis become epic-like rather than story-sized.
- **Fix:** Split into (a) reproducible runtime/app factory/health, (b) migration + demo seed/reset + epoch seam, and (c) DB test harness. Preserve that ordering before Story 1.3.

### 7. Story 1.2 front-loads too much of the component inventory

- **Evidence:** Its AC names header, buttons, cards, filters, inputs, state panels and toast while also requiring theme adapters, 200% typography, Web focus, touch floors and async-state semantics.
- **Risk:** Feature compounds such as filter/card/composer have no real consumer yet, encouraging speculative components that later stories rewrite.
- **Fix:** Keep theme, button, app-header, state-panel and accessibility primitives in 1.2; let `hollow-card`, `filter-chips` and `composer` land in their first owning feature story against the canonical token contract.

## Low findings

### 8. Story 4.2 duplicates one acceptance line

- **Evidence:** `And 末页返回 next_cursor:null。` appears twice consecutively.
- **Fix:** Remove the duplicate line; behavior is otherwise testable.

## Dependency topology summary

| Consumer story | Required capability | Current owner | Direction |
|---|---|---|---|
| 1.3 | reset session epoch | 1.1 | backward — valid |
| 1.3 | login shared rate limiter | 1.5 | **forward — invalid** |
| 2.1 | ledger-backed coin summary | 2.4 / 5.3 | **forward — invalid** |
| 2.2 | usable EditProfile | 5.2 | **forward epic — invalid** |
| 3.1 / 3.2 | invitation expiry reconciliation | 3.4 | **forward — invalid** |
| 4.1–4.5 | accepted invitation/conversation | Epic 3 | backward — valid |
| 5.2 | Profile surface | 5.1 | backward — valid |
| 5.3 | Profile surface and existing ledger mutations | 5.1 + Epics 2–3 | backward — valid |
| 5.4 | SafetyCenter block management | 4.4 | backward — valid |

## Readiness recommendation

Do not begin unattended parallel story development yet. Reorder/narrow the four forward-dependency clusters and split Story 1.1 before generating implementation story files. After those edits, rerun a mechanical dependency pass; FR/UX coverage does not need redesign.

**READY criteria:** Critical 0, High 0, and every story's AC verifiable using only prior stories plus its own changes. Medium sizing concerns may be accepted into development only if the sprint explicitly sequences the engineering-baseline splits.
