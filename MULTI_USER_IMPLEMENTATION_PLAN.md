# Multi-user implementation plan

Status on 2027-01-01: direction approved with revisions, which are included here. **Phase 0 is merged into `main` (pull request #6).
Phases 1, 2 and 3 are done locally. Phase 4, launch, needs separate approval.** Nothing here has been applied to production.

## Decisions

1. **Sign-in library:** self-hosted Better Auth with the existing Next.js, Drizzle and PostgreSQL. Check for the newest patched stable version just before installing.
2. **Sign-in method:** Google only for the invite-only beta. Email codes can follow once there is a domain to send from.
3. **Owner:** the owner's Google address is asked for privately before launch and typed into a command. It is never in code, documents or logs. Data is tied to an internal user id that never changes, not to the address.
4. **Row-level security (RLS):** required before the first outside user joins.
5. **Backups:** verified full dumps, encrypted, stored off-site, with fixed retention and restore tests.
6. **Database safety:** first, as a separate small pull request (Phase 0).
7. **Hosting and size:** one deployment and one shared Neon database on Vercel, for about 5 to 20 invited people. No public registration and no extra paid services unless measured use justifies them.
8. **Fresh start:** the multi-user app gets a new, empty database. Existing records are not moved, because the owner can easily enter them again. The current production database stays untouched until the owner approves retiring it.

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
2. **Scoped queries:** `asUser()` in `db/planner.ts` is the only way to planner tables. The user comes from `requireUser()`, never from the browser. A lint rule blocks other imports. Someone else's id behaves like a missing record.
3. **RLS:** PostgreSQL itself hides and refuses other users' rows.
4. **Constraints:** combined foreign keys such as `(user_id, goal_id)`, and unique rules per user.
5. **Tests:** automated cross-user tests using the real runtime role.

### Database roles

- **`planner_migrator`:** owns the tables. Used only by the migration command, from a separately stored address that is never in Vercel.
- **`planner_maintenance`:** used only for approved work across users, such as dumps and restores. It may bypass RLS, is never in Vercel, and has no login except while in use.
- **`planner_app` (runtime):** reads and writes planner tables, and nothing else. Not an owner, superuser or `BYPASSRLS` role, and a member of no other role. It cannot read sessions, sign-in accounts or invites.
- **`planner_auth` (runtime):** used only by Better Auth and the admin page, through its own small connection pool. It reads and writes users, sessions, invites and feedback, and has no access to planner tables. Even a fault in the admin page therefore cannot show planner content.
- Both runtime roles must be **created with SQL**. Neon documents that roles made in its Console or API join `neon_superuser`, which includes `BYPASSRLS`. SQL-created roles do not.
- When it connects, the app refuses a role that is not the expected one, has administrator rights, belongs to another role, owns or can create anything, or can use a table it should not (`checkRole` in `db/multi-user.ts`).
- `db/roles.sql` creates the four roles, without passwords, before the first migration. `drizzle-multi/0002_access.sql` holds the rights and policies. No database function runs with more rights than its caller.
- The app cannot make an owner: it cannot change a role, and can only invite members. The one owner invite is made with `planner_migrator` at launch.

### How RLS gets the user

- `withUser(userId, work)` opens a transaction, runs `set_config('app.user_id', <id>, true)` and then the queries. `true` limits the value to that transaction. Neon documents this form as safe with its pooling and warns against the session-wide form.
- Each planner table has `ENABLE` and `FORCE ROW LEVEL SECURITY`, and separate policies for `SELECT`, `INSERT`, `UPDATE` and `DELETE`. `USING` limits which rows can be seen or changed, and `WITH CHECK` stops a row being created for, or handed to, someone else. An unset or empty value matches no rows, so a forgotten context fails closed.
- `FORCE` also applies to the owner of the tables. Backups, and any later migration that changes rows, need a path that is allowed to bypass it. Confirm on a Neon development branch which role has that right; `pg_dump` stops with an error instead of silently leaving rows out.
- If Neon's pooler, the driver or Better Auth turns out not to fit this pattern, work stops and the alternatives are presented first. No workaround is built without approval.
- **Proven locally** in `tests/multi` against the real tables: isolation holds through PgBouncer in transaction mode, with shared connections, failed, cancelled and abandoned transactions. `npm run test:server` runs this on a throwaway server.
- Cost: three extra round trips per page or action. One `withUser` per page and the driver's optional `pipeline` setting keep an 8-query page near 30 ms instead of 100 ms at a simulated 5 ms round trip. Security never depends on it: the same tests pass with it off. Check again on Neon.
- The embedded local database has one all-powerful user, so each query there switches to the restricted role first. The same tests also run on a real PostgreSQL server, where the roles log in themselves.

## Ownership matrix

- **Owned directly (`user_id` required):** tasks, habits, journal, goals, content, transactions, health logs, reviews, events, month plans, vision items, dropdown options, points.
- **Owned through a parent, and also carrying `user_id`:** habit logs (habit) and goal sub-tasks (goal).
- **New, one row per user:** preferences (name, theme, currency, time zone, active year, "hide completed", onboarding done).
- **New, one row per user and year:** planning years (year and word of the year). Goals gain a year, which must be one of that user's planning years; reviews and month plans already contain it. No screen or rule may assume a fixed year.
- **Sign-in tables (`planner_auth` only):** user, session, account, verification, rate limit, invites.
- **Feedback:** written by its author, read by the admin.
- **Calculated, never stored:** levels, streaks and goal progress.
- **Dropped from the new schema:** `settings`. Preferences and Better Auth's rate limits replace it.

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
- Email and password endpoints stay off, only three addresses are open (start sign-in, Google's callback, sign-out), automatic account linking is off, and no admin or organization plugin is used (the admin plugin can sign in as other users).
- Every refusal shows the same message, "The planner is by invitation only", whether or not the address is known.
- **Sole owner:** the database refuses to delete, disable or demote the last active owner.

## Privacy and user data

- **Admin page:** name, email, joined, last active, status, invites and feedback. Actions: invite, revoke an invite, disable, end sessions, and mark feedback as handled. Deleting someone's account needs their address typed as confirmation. No planner content, no counts of it, no signing in as someone else, and no analytics.
- **Privacy page:** says plainly that the database operator could technically read entries, that data is not end-to-end encrypted, what is stored, where, and for how long.
- **Export:** one JSON file with everything the person owns, including soft-deleted records still held. A test fails if a new table is missing from it.
- **Deletion:** needs a recent Google sign-in and a typed confirmation, then removes everything in one transaction.
- **Sessions:** 30 days, visible and revocable by the user. Signing out reloads the page fully.
- **Not stored:** Google's tokens and the IP address of a session. Rate limiting keeps addresses in its own table; the database clears them a day after their last use.
- **Logs:** ids and error types only. No titles, notes, amounts or addresses in logs, URLs or error reports. Database error messages can contain values, so they are not logged as they are.
- **Vision images:** only `https` addresses, no referrer (already in place), and a short note that the image site sees the viewer's IP address. The server does not fetch images itself, because that would let users make it contact internal addresses.
- **Caching:** signed-in responses are `private, no-store`, and user data is never put in a shared cache.

### Retention

- Soft-deleted records: 30 days, then removed for good. Clean-up runs when that user next saves something, so for someone who stops using the app it waits until they return or delete the account.
- Deleted accounts: removed from the live database at once.
- Encrypted dumps: 35 days. Neon history: its plan's window (6 hours on Free, up to 7 days on Launch).
- A list of deleted account ids, without names or addresses, is kept in the database (`deleted_accounts`, filled by a trigger) and with the backups for 35 days. After any restore, those accounts are deleted again before the app reopens. If the old database is lost completely, deletions since the last saved list are not known.

## Backups

- Take a full `pg_dump` over the direct address before every production migration once the database holds data, and weekly once others use the app. Neon advises against dumping through the pooled address.
- Encrypt each dump on the machine that makes it. Store it in a different provider's account from the database, with the key in a password manager and not beside the dump.
- Restoring production always needs the owner's approval, and goes into a separate branch or database first.
- A backup counts only after it has been restored into a local, isolated PostgreSQL and its row counts match. Repeat this monthly during the beta.
- Before inviting anyone, choose between Neon Free (6 hours of history, so up to a week could be lost) and a paid plan with 7 days.

## New database

- **A separate, empty Neon project**, not a branch of the current one. A normal Neon branch starts as a copy of its parent's data and roles. A new project has its own address and passwords, so the old app and all its deployments cannot reach it. Neon Free allows 100 projects.
- **A fresh set of migrations** in `drizzle-multi/`, for an empty database. `user_id` is required from the start, with per-user unique rules, combined foreign keys, and points keyed by user and source. It includes the rights and row-level security, so they are in place before any data exists.
- **Rules in the database itself:** an invite is needed and used up when an account is created; there is one owner, who cannot be deleted, disabled or demoted; disabling an account ends its sessions; one open priority per user.
- The production migration command refuses a database with a different migration history. It works with `drizzle-multi/` since step 6, so it cannot change the old database.
- The local embedded database moves to a new folder in `.data/`. The old folder is left alone.
- No scripts are written to copy, assign, compare or reconcile old records.

## Launch

Each step needs approval. Until step 4, the current app keeps running on its own database.

1. **Create** the Neon project, its label, the first migration and the roles. Check on the real server that the runtime roles cannot bypass RLS.
2. **Set Vercel's Production settings:** the new runtime addresses, `BETTER_AUTH_URL`, a new `BETTER_AUTH_SECRET` and the Google sign-in keys. Remove `DATABASE_URL` and `APP_PASSWORD`. The new app uses new variable names, so it cannot start on the old database.
3. **Create the owner invite** with a command into which the owner types their address.
4. **Deploy.** The owner signs in, completes onboarding and uses the app for a few days.
5. **Restore a backup** once, then open invitations when every acceptance criterion passes.
6. **Retire the old database** later, only with the owner's explicit approval.

**Rollback before anyone is invited:** return to the previous Vercel deployment. It still has its own settings and the untouched old database.

**Rollback after the first outside user joins:** only to another multi-user version, or fix forward. The old app cannot show anyone else's data, but it would lock everyone out and show old records. To recover data, restore into a separate database and copy back only the affected user's rows.

**Old deployments** keep working with the PIN on the old database until it is retired. They hold only the owner's old records.

## Phases

- **Phase 0, database safety (small, low risk):** done on a branch, awaiting review.
- **Phase 1, foundation (large, high risk):** done locally. New schema, Better Auth, roles, RLS, `withUser`, scoped queries, preferences, planning years. Local only.
- **Phase 2, security tests (small to medium, medium risk):** done locally. Full isolation, connection pool and session tests on real PostgreSQL, and one backup and restore rehearsal.
- **Phase 3, beta features (medium, medium risk):** done locally. Invites, onboarding, admin, feedback, export, deletion, privacy page.
- **Phase 4, launch (small, medium risk):** the six steps above.
- **Phase 5, P1** and **Phase 6, P2:** the original roadmap, built on this foundation. P2 follows feedback from real users.

Each phase has its own branch and pull request, and stops for approval.

### Phase 0: what it does

- Builds never change a database. A production build without a database setting stops, and so does a preview with an unknown database.
- Production migrations have their own command and address. The backup check is skipped for an empty database, so it does not slow the first setup. For later migrations, the command checks the Neon branch, the database label, that the role owns the tables, the migration history, and that a dump less than 24 hours old was restored successfully. Then a person types a confirmation, and the result is reported as succeeded or failed.
- Outside the live app, two independent checks must pass: the address (allowlist, Neon branch name, matching pooled and direct addresses, no hidden overrides) and a label stored in the database. An unlabelled database counts as production. On Neon, a label counts only on the branch it was written for.
- Still shared until Phase 1: the app and migrations use the same database role. The separate migration address keeps it out of builds, but the role itself is not yet limited.
- The page-size trim suggested earlier is left out, because this phase covers safety only.

### Phase 1: proposed steps

Local databases only. Every step ends with all tests passing.

1. **Check the pattern first.** Done locally on 2026-12-31: it holds. The proof of concept has since become `db/with-user.ts` and `tests/multi`. Neon itself still needs checking, with separate approval.
2. **Install Better Auth.** Done on 2026-12-31: `better-auth` 1.7.32, pinned, no plugins. Configuration in `lib/better-auth.ts`, tables described in `db/auth-schema.ts`, connected in step 5.
3. **New schema.** Done on 2026-12-31, on empty local databases only: `db/planner-schema.ts`, `db/auth-schema.ts` and `drizzle-multi/`. The old schema and `drizzle/` were removed in step 6.
4. **Roles and policies**, with a startup check of the runtime role. Done on 2026-12-31, on local databases only.
5. **Google sign-in, sessions and `requireUser()`** replace the PIN on the multi-user branch. Done on 2026-12-31 with a simulated Google. `main` keeps the PIN and stays deployable until launch.
6. **Scoped queries.** Done on 2027-01-01, on local databases only. Every page and action uses `asUser()`; an account gets its preferences, planning year and dropdown lists on first use. The old schema, `getDb()`, the welcome page and the test bypass are gone. The app does not read `DATABASE_URL`, and a Vercel build stops while the old settings are present. Two-user tests cover every page and action, with and without row-level security. A backup by `planner_maintenance` was restored and accepted by the migration command on a local PostgreSQL 18. Known: without pipelining, `pg` 8 warns once that queries sent together will need another way in `pg` 9; check this before that upgrade.
7. **Per-user name, theme, currency, time zone, year and word.** Done on 2027-01-01, together with "hide completed". `asUser()` reads them with each page, and "today" follows the chosen time zone. The account's theme is applied before the first paint. Goals are shown for the active year.
8. **Measure** page speed against P0. Done on 2027-01-01; figures in `IMPROVEMENT_PLAN.md`. Loading in the browser is unchanged. The server takes about 20 ms longer per page, plus 6 more round trips to the database, so the app must run in the database's region.

### Phases 2 and 3: result

Done on 2027-01-01, on local databases only.

- **Recovery rehearsal** (`npm run test:recovery`), with an administrator without superuser rights, as on Neon: set up, label, migrate, invite the owner, encrypted dump, restore with every row of every table compared, delete an account, lose the database, recover it, delete the account again, and check the roles, rules and app start.
- **Found and fixed:** after signing out, the Back button could show pages from the browser's memory. A database failure while checking a session put the session's token in the error log. Google's picture address was stored without being used.
- **New table and column** (`drizzle-multi/0003_account_care.sql`): `deleted_accounts`, and the last day someone was active.
- **Sign-in again before deleting** means going through Google's account choice within the last 10 minutes. Google may not ask for the password again.
- **Not testable locally:** real Google sign-in, Neon's own roles, pooler and history. They are part of the launch checklist.

### Launch checklist

Before deploying:

- [ ] Owner decides: Neon Free (6 hours of history) or paid (7 days), and where encrypted dumps are kept.
- [ ] New, empty Neon project in the region of the Vercel functions. The old project stays untouched.
- [ ] `db/roles.sql` as administrator, four passwords, label `production`, first migration.
- [ ] Check on Neon that `planner_app` and `planner_auth` pass the role check, and that `planner_maintenance` can make a dump. If Neon does not let the administrator grant `BYPASSRLS`, stop and choose another way to make backups.
- [ ] Google client for the live address; app name and contact address filled in; **publish** the app in Google Auth Platform.
- [ ] Vercel, Production only: the two database addresses, a new `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and the Google keys. Remove `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `APP_PASSWORD`. No database for previews.
- [ ] Owner types their Google address into `npm run invite -- --production`.
- [ ] Pull request reviewed and merged. Merging into `main` deploys the live app, so only after everything above.

After deploying, before inviting anyone:

- [ ] Real Google sign-in on phone and laptop; an uninvited account is refused; the welcome page, export and sign-out work.
- [ ] A second test account sees nothing of the owner's; then delete it on the Account page.
- [ ] Old deployments and the PIN give no access to the new database.
- [ ] Dump, encrypt, restore and compare once with the live database. Set a weekly reminder for dumps, and a monthly one for a restore.
- [ ] Vercel's logs show no names, addresses or entries.
- [ ] Read the privacy page once more against the choices made above.
- [ ] Use it for a few days, then invite people one by one.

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
- **Old sign-in:** the PIN and old cookies give no access to the new app.
- **Shared device:** one person signs out and another signs in; nothing of the first is visible, including with the Back button.
- **Backups:** restore, compare row counts, and re-delete accounts removed since the dump.
- **Migrations:** the first one builds an empty database, a repeated run changes nothing, and a failed run rolls back.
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
- No query on planner tables exists outside `asUser()`.
- The runtime roles own nothing and cannot bypass RLS, checked on production itself.
- An uninvited person cannot create an account through any endpoint.
- Old deployments, the PIN and the old database password give no access to the new database.
- A backup has been restored, and account deletion holds after a restore.
- Export and deletion work without help, and the privacy page is published.
- No admin page, log or error report shows planner content.
- Builds, previews and local commands cannot change production.

## Still to confirm

- The owner's Google address (asked for privately, at launch).
- Neon Free or paid, and where encrypted dumps are stored.
- Which Vercel environments have the production `DATABASE_URL`, so that previews can be kept away from it.
- Which Neon role may bypass RLS for dumps.
- Whether Google shows a warning screen to new users.
- Real Google sign-in. Tests use a stand-in for Google's reply.

## Sources

[Better Auth database hooks](https://better-auth.com/docs/concepts/database), [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [users and accounts](https://better-auth.com/docs/concepts/users-accounts), [November 2026 security release](https://vercel.com/kb/bulletin/better-auth-november-2026-security-release.md), [Auth.js joins Better Auth](https://better-auth.com/blog/authjs-joins-better-auth), [Neon roles](https://neon.com/docs/manage/roles), [Neon pooling](https://neon.com/docs/connect/connection-pooling), [Neon pg_dump](https://neon.com/docs/manage/backup-pg-dump), [Neon plans](https://neon.com/docs/introduction/plans), [Neon branches](https://neon.com/docs/introduction/branching), [Vercel Hobby](https://vercel.com/docs/plans/hobby)
