# Row-level security proof of concept

Phase 1, step 1. Separate from the app: it has its own tables, roles and local servers, and the app imports nothing from here.
Delete this folder once `withUser` and its tests are part of the app.

| File | Purpose |
| --- | --- |
| `schema.sql` | three roles, four small tables, policies |
| `with-user.ts` | `withUser` and the startup check of the runtime role |
| `rls.test.ts` | the tests, through PgBouncer in transaction mode with 2 server connections |
| `measure.ts` | the cost, with and without network delay |
| `run.sh` | starts throwaway local servers and removes them afterwards |

```bash
export PG_BIN=/path/to/postgresql/bin PGBOUNCER=/path/to/pgbouncer    # psql must be installed too
poc/rls/run.sh npx vitest run --config poc/rls/vitest.config.ts
PIPELINE=1 poc/rls/run.sh npx vitest run --config poc/rls/vitest.config.ts
poc/rls/run.sh npx tsx poc/rls/measure.ts
```

## Results (2026-12-31)

PostgreSQL 18.7, PgBouncer 1.25.1, pg 8.23.1, drizzle-orm 0.45. All 19 tests pass, and 20 with pipelining. With the policy on `goals` switched
off, 16 of 19 fail. With the user set for the session instead of the transaction, 7 fail. So the tests do notice both mistakes.

Median time in ms. The delay is simulated, so read these as comparisons, not as Neon's speed.

| | no delay | 2 ms round trip | 5 ms round trip |
| --- | --- | --- | --- |
| 1 query, no RLS | 1.9 | 4.2 | 8.5 |
| 1 query, `withUser` | 6.3 | 17.6 | 35.0 |
| 8 queries, no RLS, 5 connections | 3.0 | 9.2 | 14.8 |
| 8 queries, `withUser`, one after another | 8.7 | 49.6 | 100.6 |
| 8 queries, `withUser`, pipelined | 4.3 | 24.0 | 30.5 |

The policies themselves are cheap: PostgreSQL checks the user once per query and still uses the index. The cost is three extra round
trips per transaction (begin, set user, commit).

## Rules for the app

- One `withUser` per page or action, with `pipeline: true` on the pool and `Promise.all` for independent reads.
- Never nest `withUser`, and never call other services inside it. It holds a connection.
- Never set the user for the session. PgBouncer passes that on to the next person.
- The runtime role gets no `TRUNCATE`; row-level security does not cover it.
- Never accept a new row's id from the browser. A taken id gives an error that reveals it exists.
- Drizzle queries run only when awaited.
