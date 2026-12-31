# Improvement plan and progress

Working record for the improvement project. Newest results are at the bottom of each section.

## Decisions

- All development and tests use the embedded database. `PLANNER_TEST_DB` overrides every connection string.
- Today's mountain, trail and hiker are drawn in a band at the top of the page, not in the full-screen background.
- Deleting a completed task or sub-task keeps the points it earned.
- P0 needs no database migration and rewrites no existing rows.

## P0 checklist

- [x] 1. Test setup and performance baseline
- [ ] 2. Task points and priority
- [ ] 3. Failed saves
- [ ] 4. Midnight and dates
- [ ] 5. Login protection and content security policy
- [ ] 6. Today layout
- [ ] 7. Readability, loading states and phone menu
- [ ] 8. Revalidation

## Performance

Laboratory figures only: production build on one machine, embedded database, 4x CPU slowdown, 150 ms latency, 1.6 Mbit/s,
median of 5 loads. "Tick" is the slowest event while ticking a habit, a stand-in for INP. No real-user data has been collected.

| | LCP | CLS | Tick | Transfer |
| --- | --- | --- | --- | --- |
| Before, Today 390px | 728 ms | 0.013 | 64 ms | 344 KB |
| Before, Today 1440px | 748 ms | 0.002 | 72 ms | 358 KB |
| Before, Journey 390px | 708 ms | **0.169** | - | 341 KB |
| Before, Journey 1440px | 736 ms | 0.000 | - | 353 KB |

## Known limits

- Node 22.13 is too old for Vitest 5, so Vitest 4 is used.
- npm 10.9 crashes when adding Vitest to this lock file ("edgesOut"), so it was added with npm 11. `vite` is listed explicitly because
  without it npm 10 (which Vercel uses) rejects the lock file.
