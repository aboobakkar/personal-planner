# Improvement plan and progress

Working record for the improvement project. Newest results are at the bottom of each section.

## Decisions

- All development and tests use the embedded database. `PLANNER_TEST_DB` overrides every connection string.
- Today's mountain, trail and hiker are drawn in a band at the top of the page, not in the full-screen background.
- Deleting a completed task or sub-task keeps the points it earned.
- P0 needs no database migration and rewrites no existing rows.
- The planner becomes multi-user before P1. Design and decisions: `MULTI_USER_IMPLEMENTATION_PLAN.md`.
- The multi-user app starts with a new, empty Neon database. Today's records are not moved, and the current production database stays untouched until its retirement is approved.
- Builds never change a database. Production migrations are a separate command with their own address, a verified backup and a typed confirmation.

## P0 checklist

- [x] 1. Test setup and performance baseline
- [x] 2. Task points and priority
- [x] 3. Failed saves
- [x] 4. Midnight and dates
- [x] 5. Login protection and content security policy
- [x] 6. Today layout
- [x] 7. Readability, loading states and phone menu
- [x] 8. Revalidation

## Performance

Laboratory figures only: production build on one machine, embedded database, 4x CPU slowdown, 150 ms latency, 1.6 Mbit/s,
median of 5 loads (3 for the "after" rows). "Tick" is the slowest event while ticking a habit, a stand-in for INP. No real-user data has been collected.

| | LCP | CLS | Tick | Transfer |
| --- | --- | --- | --- | --- |
| Before, Today 390px | 728 ms | 0.013 | 64 ms | 344 KB |
| Before, Today 1440px | 748 ms | 0.002 | 72 ms | 358 KB |
| Before, Journey 390px | 708 ms | **0.169** | - | 341 KB |
| Before, Journey 1440px | 736 ms | 0.000 | - | 353 KB |
| After, Today 390px | 720 ms | 0.032 | 56 ms | 361 KB |
| After, Today 1440px | 760 ms | 0.002 | 80 ms | 388 KB |
| After, Journey 390px | 724 ms | **0.003** | - | 359 KB |
| After, Journey 1440px | 780 ms | 0.000 | - | 380 KB |

Reading: P0 did not make loading faster, and pages are 17 to 30 KB larger. The layout shift on Journey is gone. LCP and tick
differences are within the noise of 3 runs. Client JavaScript for all routes: 244 KB before, 251 KB after (gzipped).

### Phase 1 against P0

Measured on 2027-01-01, on one machine: `main` and the multi-user version, both production builds on the same local PostgreSQL 18, with the
same data (400 tasks, 900 point entries, 300 transactions; the new version also holds 19 other people's). Requests alternate between the two.

| Median | P0 | Phase 1 |
| --- | --- | --- |
| Server, all 11 pages, database beside the app | 43 ms | 64 ms |
| Server, all 11 pages, database 5 ms away | 46 ms | 112 ms (99 ms with pipelining) |
| LCP, Today 390 / 1440px | 996 / 1048 ms | 980 / 1056 ms |
| LCP, Journey 390 / 1440px | 1024 / 1064 ms | 1020 / 1120 ms |
| Tick saved, Today 390 / 1440px | 543 / 533 ms | 510 / 551 ms |
| Transfer, Today 390px | 367 KB | 370 KB |
| Client JavaScript, all routes, gzipped | 254 KB | 256 KB |

15 rounds for the server; 5 loads for the browser, with a 4x CPU slowdown, 150 ms latency and 1.6 Mbit/s. These browser figures are not
comparable with the table above, which used an embedded database.

Reading: what a person sees is unchanged, within the noise. The server does more: two queries for the session, then a transaction that sets
the user and reads their settings. That is 7 round trips in a row where P0 needed 1, so distance to the database now matters. Keep the
app in the database's region, and turn on `PLANNER_DB_PIPELINE` once it has been checked on Neon. 60 overlapping requests from 20 people
all succeeded.

## What changed in P0

| Step | Finding | Change | Main files |
| --- | --- | --- | --- |
| 2 | Task and points were saved separately; a finished priority hid a new one | One transaction with a lock; repeats do nothing; the open priority wins | `app/actions.ts`, `lib/tasks.ts` |
| 3 | One failed save replaced the whole page | Change is put back, message with Retry where repeating is safe; an ended session goes to login | `components/use-save.ts`, `components/toast.tsx` |
| 4 | Open pages kept yesterday's date; late ticks counted for the wrong day | Refresh at midnight, unless a form holds unsaved text; habit ticks send their day | `components/client-setup.tsx` |
| 5 | 30 wrong tries by anyone locked the owner out; no content security policy | Known-device cookie; policy with nonce | `lib/session.ts`, `proxy.ts` |
| 6 | Priority card started at 653px (1440x900) and 861px (390x844) | Compact header; card needs no scrolling at either size; reschedule, undo, hide completed | `components/today-board.tsx`, `components/scenery.tsx` |
| 7 | Cards 45% opaque; one loading card for all routes; menu let focus escape | Surface variables, skeleton per route, `<dialog>` menu, reduced motion | `app/globals.css`, `components/nav.tsx`, `loading.tsx` files |
| 8 | Every save invalidated the whole layout | `refresh()`; tests confirm the other pages stay in step | `app/actions.ts` |

Contrast was calculated for the lightest and darkest scenery behind the most see-through card: text is at least 4.7:1 and
input and checkbox borders at least 3.2:1. This does not cover text placed directly on the scenery (page titles, the greeting).

## Not verified

- Locking under load was tested on a local PostgreSQL server, not on Neon.
- No screen reader, iPhone or Android device was used. Browser tests run in Chromium only.
- Production query times and real-user performance were not measured.

## Roadmap

1. [x] P0 final check. Found: local runs and migrations could reach production. Fixed in step 2a.
2. [x] P0 pull request (#5), merged and live.
   - [x] 2a. Phase 0, database safety: merged (#6).
3. [x] Multi-user foundation: sign-in, database roles, row-level security, scoped queries (Phase 1).
   - [x] Step 1, row-level security proof of concept on local servers; now part of `tests/multi`.
   - [x] Step 2, Better Auth 1.7.32 installed and configured, not connected to the app.
   - [x] Step 3, new multi-user schema and its own migrations in `drizzle-multi/`, beside the current ones.
   - [x] Step 4, database roles and row-level security, on local databases.
   - [x] Step 5, Google sign-in, sessions and `requireUser()`.
   - [x] Step 6, every page and action limited to the signed-in user; old database code removed.
   - [x] Step 7, per-user name, theme, currency, time zone and year.
   - [x] Step 8, page speed measured against P0 (see "Performance").
4. [x] Security tests on real PostgreSQL, and a backup and recovery rehearsal (Phase 2), on local servers.
5. [ ] Invite-only beta on the new database.
   - [x] Welcome page, invites, admin, feedback, export, account deletion and privacy page (Phase 3), locally.
   - [ ] Launch (Phase 4): see the checklist in `MULTI_USER_IMPLEMENTATION_PLAN.md`.
6. [ ] P1: goal priority, money categories, budgets and the rest (Phase 5).
7. [ ] P2, after feedback from real users (Phase 6).

Every step needs approval before it starts. Rules for all later migrations, P1 and P2:

- Every new planner table has `user_id`, per-user unique rules, combined foreign keys to its parent, and row-level security.
- Every new query runs in `asUser()` with `mine(...)`, and every new page and action is covered by the two-user tests.
- New tables are added to the export, and account deletion is tested with them.
- No fixed year, currency, name or time zone.
- After launch, migrations work with the version that is live while they run.

The P0 page-size increase (338 to 354 KB in a second measurement at 390px) comes mostly from new features and from drawing the landscape
twice. Drawing it once is an optional P1 task.

## Known limits

- Better Auth skips its origin and redirect checks when a variable named `TEST` is set. `lib/better-auth.ts` turns them on explicitly; keep that.
- Kysely, which comes with Better Auth, needs Node 22 or newer. Check that Vercel uses it.
- `N` is a single-letter shortcut that cannot be switched off yet, which WCAG 2.1.4 asks for. Add the switch with Settings in P1.
- The policy blocks the Vercel toolbar on preview deployments.

- Node 22.13 is too old for Vitest 5, so Vitest 4 is used.
- npm 10.9 crashes when adding Vitest to this lock file ("edgesOut"), so it was added with npm 11. `vite` is listed explicitly because
  without it npm 10 (which Vercel uses) rejects the lock file.
