# Multi-user implementation plan

Status on 2026-12-31: direction approved with revisions, which are included here. **Phase 0 is implemented on `feature/phase-0-database-safety` and awaits review.
Phase 1 has not started and needs separate approval.** Nothing here has been applied to production.

## Decisions

1. **Sign-in library:** self-hosted Better Auth with the existing Next.js, Drizzle and PostgreSQL. Check for the newest patched stable version just before installing.
2. **Sign-in method:** Google only for the invite-only beta. Email codes can follow once there is a domain to send from.
3. **Owner:** the owner's Google address is asked for privately before the migration and typed into a command. It is never in code, documents or logs. Data is tied to an internal user id that never changes, not to the address.
4. **Row-level security (RLS):** required before the first outside user joins.
5. **Backups:** verified full dumps, encrypted, stored off-site, with fixed retention and restore tests.
6. **Database safety:** first, as a separate small pull request (Phase 0).
7. **Hosting and size:** one deployment and one shared Neon database on Vercel, for about 5 to 20 invited people. No public registration and no extra paid services unless measured use justifies them.

## Current architecture findings

- One shared PIN and a signed cookie that only says "signed in". There are no users, and one device's session cannot be ended on its own.
- 16 tables without an owner: 15 hold planner data, one holds settings. About 30 page queries and every action in `app/actions.ts` read or change rows by id alone.
- Five rules assume one person: one health log per date, one review per month, one plan per month, one option per name, and one points entry per source.
- `settings` mixes the name and word of the year with login counters.
- Pages are not cached on the server. The service worker stores only the offline notice.
- The owner's name is the default greeting in `lib/config.ts`. Currency comes from the environment. The year 2027 is fixed in `PLANNER_YEAR`.
- P0 is merged (pull request #5) and live. It changed no tables.

## Why Better Auth

- **Better Auth in the app (chosen).** Medium complexity, no fee. Users live in the same database, so foreign keys can enforce ownership, and it can be tested locally. The cost is patching promptly: its November 2026 release fixed 12 advisories.
- **Neon's managed version.** Neon does the patching. Invite checks need a webhook, and it cannot run on the local test database. This is the fallback.
- **Auth.js.** Now maintained by the Better Auth team, which recommends Better Auth for new projects.
- **Clerk.** Quick to start, but users live outside the database and deletion must be kept in sync.
- **Extending the PIN login.** Means writing account security ourselves. Rejected.

## Security in layers

A mistake in one layer must not expose data, because the next one still holds.

1. **Session:** `requireUser()` checks the session in the database once per request. Every page and action calls it. `proxy.ts` only redirects quickly and is never the security check. Cookie caching stays off, so a disabled account stops at once.
2. **Scoped queries:** `db/scoped/*` is the only code that may touch planner tables. The user comes from `requireUser()`, never from the browser. A lint rule blocks other imports. Someone else's id behaves like a missing record.
3. **RLS:** PostgreSQL itself hides and refuses other users' rows.
4. **Constraints:** combined foreign keys such as `(user_id, goal_id)`, and unique rules per user.
5. **Tests:** automated cross-user tests using the real runtime role.

### Database roles

- **`planner_migrator`:** owns the tables. Used only by the migration command, from a separately stored address that is never in Vercel.
- **`planner_maintenance`:** used only for approved work across users, such as dumps and restores. It may bypass RLS, is never in Vercel, and has no login except while in use.
- **`planner_app` (runtime):** reads and writes planner tables, and nothing else. Not an owner, superuser or `BYPASSRLS` role, and a member of no other role. It cannot read sessions, sign-in accounts or invites.
- **`planner_auth` (runtime):** used only by Better Auth and the admin page, through its own small connection pool. It reads and writes users, sessions, invites and feedback, and has no access to planner tables. Even a fault in the admin page therefore cannot show planner content.
- Both runtime roles must be **created with SQL**. Neon documents that roles made in its Console or API join `neon_superuser`, which includes `BYPASSRLS`. SQL-created roles do not.
- At startup, the app refuses to run if its role is a superuser, has `BYPASSRLS` or owns a planner table.

### How RLS gets the user

- `withUser(userId, work)` opens a transaction, runs `set_config('app.user_id', <id>, true)` and then the queries. `true` limits the value to that transaction. Neon documents this form as safe with its pooling and warns against the session-wide form.
- Each planner table has `ENABLE` and `FORCE ROW LEVEL SECURITY`, and separate policies for `SELECT`, `INSERT`, `UPDATE` and `DELETE`. `USING` limits which rows can be seen or changed, and `WITH CHECK` stops a row being created for, or handed to, someone else. An unset or empty value matches no rows, so a forgotten context fails closed.
- `FORCE` also applies to the owner. Backups and data migrations need a path that is allowed to bypass it. Confirm on a Neon development branch which role has that right; `pg_dump` stops with an error instead of silently leaving rows out.
- If Neon's pooler, the driver or Better Auth turns out not to fit this pattern, work stops and the alternatives are presented first. No workaround is built without approval.
- Cost: a page's queries share one connection and add a few round trips. Measure this in Phase 1 against the P0 figures.
- The embedded local database runs as a superuser, which ignores RLS. `withUser` therefore switches to `planner_app` there, and the RLS tests also run on a real PostgreSQL server.

## Ownership matrix

- **Owned directly (`user_id` required):** tasks, habits, journal, goals, content, transactions, health logs, reviews, events, month plans, vision items, dropdown options, points.
- **Owned through a parent, and also carrying `user_id`:** habit logs (habit) and goal sub-tasks (goal).
- **New, one row per user:** preferences (name, theme, currency, time zone, active year, "hide completed", onboarding done).
- **New, one row per user and year:** planning years (year and word of the year). Goals gain a year; reviews and month plans already contain it. Existing goals get 2027. No screen or rule may assume a fixed year.
- **Sign-in tables (`planner_auth` only):** user, session, account, verification, rate limit, invites.
- **Feedback:** written by its author, read by the admin.
- **Calculated, never stored:** levels, streaks and goal progress.
- **System only:** `settings`, unreachable for the runtime roles and removed much later with separate approval.

## P0 work that must change

- The PIN login, attempt counters and known-device cookie are removed.
- The priority lock becomes one per user.
- Undoing a delete currently re-inserts the old id, which another user could claim. It becomes a "deleted" mark.
- Theme and "hide completed" move to the account.
- Kept: atomic points, midnight refresh, failed-save handling, security policy and loading outlines.

## Invitations

- The admin adds an address and sends the ordinary link personally. Each invite has its own expiry date (14 days unless changed) and can be revoked.
- **The database enforces the rule.** A trigger on inserting a user requires a verified address with an open invite, and marks the invite as used in the same statement. Creating the account and using the invite therefore succeed or fail together, two simultaneous attempts cannot both win, and no sign-up endpoint can go around it.
- Better Auth's checks (`validateUserInfo` and the user creation hook) run first, for a friendly message. They are not relied on for safety: the library's transactions are off by default and its documentation does not fully describe hook timing. We turn transactions on. If a sign-in is interrupted, repeating it must finish it; this is tested.
- Email and password endpoints stay off, unused paths are disabled, automatic account linking is off, and no admin or organization plugin is used (the admin plugin can sign in as other users).
- Every refusal shows the same message, "This planner is invite-only", whether or not the address is known.
- **Sole owner:** the database refuses to delete, disable or demote the last active owner.

## Privacy and user data

- **Admin page:** name, email, joined, last active, status, invites and feedback. Actions: invite, revoke an invite, disable, end sessions, and mark feedback as handled. Deleting someone's account needs their address typed as confirmation. No planner content, no counts of it, no signing in as someone else, and no analytics.
- **Privacy page:** says plainly that the database operator could technically read entries, that data is not end-to-end encrypted, what is stored, where, and for how long.
- **Export:** one JSON file with everything the person owns, including soft-deleted records still held. A test fails if a new table is missing from it.
- **Deletion:** needs a recent Google sign-in and a typed confirmation, then removes everything in one transaction.
- **Sessions:** 30 days, visible and revocable by the user. Signing out reloads the page fully.
- **Logs:** ids and error types only. No titles, notes, amounts or addresses in logs, URLs or error reports. Database error messages can contain values, so they are not logged as they are.
- **Vision images:** only `https` addresses, no referrer (already in place), and a short note that the image site sees the viewer's IP address. The server does not fetch images itself, because that would let users make it contact internal addresses.
- **Caching:** signed-in responses are `private, no-store`, and user data is never put in a shared cache.

### Retention

- Soft-deleted records: 30 days, then removed for good. Clean-up runs when that user next saves something, so for someone who stops using the app it waits until they return or delete the account.
- Deleted accounts: removed from the live database at once.
- Encrypted dumps: 35 days. Neon history: its plan's window (6 hours on Free, up to 7 days on Launch).
- A list of deleted account ids, without names or addresses, is kept with the backups for 35 days. After any restore, those accounts are deleted again before the app reopens.

## Backups

- Take a full `pg_dump` over the direct address before every production step, and weekly once others use the app. Neon advises against dumping through the pooled address.
- Encrypt each dump on the machine that makes it. Store it in a different provider's account from the database, with the key in a password manager and not beside the dump.
- Restoring production always needs the owner's approval, and goes into a separate branch or database first.
- A backup counts only after it has been restored into a local, isolated PostgreSQL and its row counts and totals match. Repeat this monthly during the beta.
- Before inviting anyone, choose between Neon Free (6 hours of history, so up to a week could be lost) and a paid plan with 7 days.

## Database changes

1. **Expand:** new tables, roles and an empty `user_id` on the 15 planner tables; per-user unique rules beside the old ones; indexes starting with `user_id`. The live app keeps working.
2. **Assign:** give all existing rows to the owner, and copy the name and word into preferences. One transaction, safe to repeat, and it stops unless the owner account is the only one.
3. **Enforce:** `user_id` required, combined foreign keys, the five single-person rules replaced, points keyed by user and source, RLS on and forced.

No column with data is dropped. Row counts, points, money totals, streak and level are compared before and after; any difference cancels the step.

## Production cutover

Each lettered phase needs its own approval. The whole sequence is rehearsed first on an isolated PostgreSQL server.

- **A. Preparation:** finish the ownership matrix, the list of unscoped queries and actions, and the rehearsal. *Rollback: none needed.*
- **B. Backup:** take a dump, restore it locally and take a Neon snapshot (Free allows one). Record row counts, points, streak, level, money totals and preferences; these are the pass marks for step E. *Rollback: none needed.*
- **C. Expand** the schema. *Rollback: leave it; the live app ignores the additions.*
- **D. Owner account:** deploy the new version without the public address, in a setup mode that allows only sign-in. The owner's address is typed into a command, which creates the one owner invite. After signing in, the owner confirms the account by its internal id. Rows are assigned here a first time, repeatably. *Rollback: clear `user_id` and remove that account.*
- **E. Cutover**, in a short maintenance window:
  1. Show a maintenance page, then change the legacy database password and end open connections. Every old deployment loses access at once, so no late write can slip in. *Rollback: give the old version the new password and redeploy it.*
  2. Take and verify a second dump.
  3. Assign the remaining rows and compare with B. *Rollback: the transaction undoes itself.*
  4. Enforce ownership, per-user rules and RLS, then verify RLS as `planner_app`. *Rollback: restore the dump from E2; nothing was written since.*
  5. Open the multi-user version with the runtime roles. Remove `APP_PASSWORD`, change `AUTH_SECRET`, and remove the legacy address from Vercel. *Rollback: fix forward. Restoring E2 loses anything written since.*
- **F. Old deployments:** open earlier production and preview URLs and confirm they show no data and the PIN does nothing. New environment variables do not reach old deployments, which is why the password is changed. Also turn on deployment protection where the plan allows, and delete deployments that are no longer needed.
- **G. Owner check:** tasks, habits, goals, content, money, health, calendar, reviews, vision board, settings, points, streak and level, by script and by the owner, over several days.
- **H. Open invitations** only when every acceptance criterion passes.

**After the first outside user joins, never return to the single-user app.** It would show everyone's data to anyone with the PIN. Fix forward, or roll back only to another multi-user version. If data must be recovered, restore into a separate database and copy back only the affected user's rows, so nobody else loses anything.

## Phases

- **Phase 0, database safety (small, low risk):** done on a branch, awaiting review.
- **Phase 1, foundation (large, high risk):** Better Auth, roles, RLS, `withUser`, scoped queries, preferences, planning years. Local only.
- **Phase 2, migration and security tests (medium, high risk):** full cutover and every rollback, rehearsed locally.
- **Phase 3, beta features (medium, medium risk):** invites, onboarding, admin, feedback, export, deletion, privacy page.
- **Phase 4, production cutover (medium, high risk):** steps A to H above.
- **Phase 5, P1** and **Phase 6, P2:** the original roadmap, built on this foundation. P2 follows feedback from real users.

Each phase has its own branch and pull request, and stops for approval.

### Phase 0: what it does

- Builds never change a database. A production build without a database setting stops, and so does a preview with an unknown database.
- Production migrations have their own command and address. It checks the Neon branch, the database label, that the role owns the tables, the migration history, and that a dump less than 24 hours old was restored successfully. Then a person types a confirmation, and the result is reported as succeeded or failed.
- Outside the live app, two independent checks must pass: the address (allowlist, Neon branch name, matching pooled and direct addresses, no hidden overrides) and a label stored in the database. An unlabelled database counts as production. On Neon, a label counts only on the branch it was written for.
- Still shared until Phase 1: the app and migrations use the same database role. The separate migration address keeps it out of builds, but the role itself is not yet limited.
- The page-size trim suggested earlier is left out, because this phase covers safety only.

### Phase 1: proposed steps

Local databases only. Every step ends with all tests passing.

1. **Check the pattern first.** On a local PostgreSQL server behind PgBouncer in transaction mode, prove RLS with `withUser`, including rollbacks and cancelled queries. Stop here if it does not hold. A Neon development branch needs separate approval.
2. **Install Better Auth** at the newest patched stable version, after listing the exact packages for approval.
3. **Schema:** sign-in tables, preferences, planning years, and `user_id` on the 15 tables, as an expand-only migration.
4. **Roles and policies**, with a startup check of the runtime role.
5. **Google sign-in, sessions and `requireUser()`**, behind a setting that is off. The PIN stays the way in until the cutover.
6. **Scoped queries, one area at a time:** tasks and habits, points, goals, money, health, content, calendar and reviews, vision, settings. Isolation tests come with each.
7. **Per-user name, theme, currency, time zone and year**, replacing the fixed ones.
8. **Measure** page speed against P0, then review.

Needed from the owner before step 5: a Google Cloud OAuth client for local use, entered in `.env` and not sent in chat.

## Onboarding

One short, skippable page: preferred name, planning year, word of the year, time zone, currency, theme (Light, Dark or Auto), starter habits and life categories. Defaults are copied into each account, so changes stay private. It keeps the mountain journey, typography and olive-green look, on phone and desktop.

## Testing

- **Isolation:** two users with matching data. For every page query and action, one user cannot see, change, delete, link to or restore the other's records. The tests list all actions and tables themselves, so a new one without a test fails.
- **RLS:** run as the real `planner_app` role, also with the app's own filters left out. Without a user context, reads return nothing and writes fail.
- **Connection pool:** many alternating users over one or two connections, including failed and cancelled transactions; no context may carry over. Repeat on a Neon development branch through its pooler.
- **Parents and children:** attaching a sub-task or habit log to another user's parent fails in the database.
- **Direct action calls:** each server action called without a session, with an ended session, and with another user's ids.
- **Invites:** uninvited, unverified, expired, revoked, reused, and many simultaneous attempts on one invite; interrupted sign-ups; every sign-in endpoint.
- **Accounts:** a disabled account is refused on its next request; the sole owner cannot be removed.
- **After migration:** the PIN, old cookies and old deployments give no access.
- **Shared device:** one person signs out and another signs in; nothing of the first is visible, including with the Back button.
- **Backups:** restore, compare, and re-delete accounts removed since the dump.
- **Migration:** nothing lost, totals unchanged, a repeated run changes nothing, and a failed run rolls back.
- **Browser:** two people at once, sessions on several devices, separate themes and preferences, onboarding on phone and desktop, export and deletion.
- **Data:** synthetic only, in isolated databases, never production.
- **Existing tests** keep passing. Google is replaced by a stand-in locally, so real Google sign-in is checked by hand.

## Costs

- A small beta probably costs nothing each month: Neon Free includes 1 GB per project and 100 compute hours, and Vercel Hobby covers non-commercial use only.
- Neon's paid plan has no minimum fee and is billed by use. It is worth it for 7 days of history once others rely on the app.
- Charging money means a paid Vercel plan. Check prices then.
- Ongoing work: security updates, backup checks and answering users.

## Acceptance criteria before the first invitation

- All tests above pass on a real PostgreSQL server with the runtime roles.
- No query on planner tables exists outside `db/scoped`.
- The runtime roles own nothing and cannot bypass RLS, checked on production itself.
- The owner's totals, streak, level and settings are the same as before the migration.
- An uninvited person cannot create an account through any endpoint.
- Old deployments, the PIN and the legacy database password give no access.
- A backup has been restored, and account deletion holds after a restore.
- Export and deletion work without help, and the privacy page is published.
- No admin page, log or error report shows planner content.
- Builds, previews and local commands cannot change production.

## Still to confirm

- The owner's Google address (asked for privately, before Phase 4).
- Neon Free or paid, and where encrypted dumps are stored.
- Which Vercel environments have the production `DATABASE_URL`, and whether earlier deployments can be opened by anyone with the link.
- Which Neon role may bypass RLS for dumps, and whether branches copy the database label.
- Whether Vercel can hold a production deployment back from the public address in this project (cutover step 3).
- Whether Google shows a warning screen to new users.
- Better Auth on this exact Next.js version: requirements match, but it is not installed.

## Sources

[Better Auth database hooks](https://better-auth.com/docs/concepts/database), [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [users and accounts](https://better-auth.com/docs/concepts/users-accounts), [November 2026 security release](https://vercel.com/kb/bulletin/better-auth-november-2026-security-release.md), [Auth.js joins Better Auth](https://better-auth.com/blog/authjs-joins-better-auth), [Neon roles](https://neon.com/docs/manage/roles), [Neon pooling](https://neon.com/docs/connect/connection-pooling), [Neon pg_dump](https://neon.com/docs/manage/backup-pg-dump), [Neon plans](https://neon.com/docs/introduction/plans), [Vercel Hobby](https://vercel.com/docs/plans/hobby)
