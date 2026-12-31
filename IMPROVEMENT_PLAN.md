# Improvement plan and progress

Working record for the improvement project. Newest results are at the bottom of each section.

## Decisions

- All development and tests use the embedded database. `PLANNER_TEST_DB` overrides every connection string.
- Today's mountain, trail and hiker are drawn in a band at the top of the page, not in the full-screen background.
- Deleting a completed task or sub-task keeps the points it earned.
- P0 needs no database migration and rewrites no existing rows.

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

## Next

P1, after review. It includes the first database migrations (goal priority, money categories, budgets).

## Known limits

- `N` is a single-letter shortcut that cannot be switched off yet, which WCAG 2.1.4 asks for. Add the switch with Settings in P1.
- The policy blocks the Vercel toolbar on preview deployments.

- Node 22.13 is too old for Vitest 5, so Vitest 4 is used.
- npm 10.9 crashes when adding Vitest to this lock file ("edgesOut"), so it was added with npm 11. `vite` is listed explicitly because
  without it npm 10 (which Vercel uses) rejects the lock file.
