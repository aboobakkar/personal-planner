# 2027 Life Planner

A private, invite-only planner you can install on your phone and laptop. Each person sees only their own data.
Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL.

## Run locally

```bash
npm install
cp .env.example .env     # skip if .env already exists; then see "Google sign-in"
npm run dev              # http://localhost:3000
```

With `PLANNER_DATABASE_URL` and `AUTH_DATABASE_URL` empty, the app uses an embedded Postgres in `.data/multi-user` and creates the
tables on first use. A new account starts with the default dropdown lists, no habits, rupees, and the current year.

This branch is not live. `main` still has the single-user planner with its PIN, on its own database. This app never reads that
database's settings (`DATABASE_URL`), and a Vercel build stops while they are still there.

## Google sign-in

In the [Google Cloud console](https://console.cloud.google.com/auth/overview), once:

1. Create or choose a project, open **Google Auth Platform** and press **Get started**.
2. App name: `Life Planner`. User support email: your own. Audience: **External** (not Personal, which allows only you and cannot be
   changed later). Contact information: your own address.
3. Add no scopes. The app asks only for name, email address and profile, so people need not be on Google's test user list.
4. **Clients → Create client → Web application**, name `Planner local`, no JavaScript origins, one **Authorized redirect URI**:
   `http://localhost:3000/api/auth/callback/google`
5. Copy the client ID and secret straight away. Google does not show the secret again.

For the live site, make a second client with `https://<your domain>/api/auth/callback/google`, so that the two never share a secret.
Preview deployments cannot sign in, because Google accepts only exact addresses.

| Variable | Value |
| --- | --- |
| `BETTER_AUTH_URL` | `http://localhost:3000` locally, the `https://` address of the live site there. No path. |
| `BETTER_AUTH_SECRET` | `openssl rand -hex 32`, a different one for each environment |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from step 5 |

Then invite yourself while `npm run dev` is stopped, start it, and open <http://localhost:3000> (not `127.0.0.1`):

```bash
npm run invite -- --owner   # the one owner; without --owner it invites a member
```

The owner invites everyone else on the **Admin** page. No email is sent: tell the person yourself.

## Databases

Local runs, tests and previews are kept away from production by two checks. Both must pass before anything else happens:

1. **Address:** outside the live app, a hosted database is refused unless its host is in `NON_PRODUCTION_DB_HOSTS`. It is also
   refused when `NEON_BRANCH` says production, or when the addresses of the app's two roles lead to different databases.
2. **Label:** the database itself says what it is for. One without a label counts as production. On Neon, a label also names its
   branch, so a label copied into a new branch does not count.

| Environment | Database | If the setting is missing or wrong |
| --- | --- | --- |
| Local development | embedded in `.data/multi-user`, or a labelled development database | embedded is used, or the start is refused |
| Automated tests | `PLANNER_TEST_DB` only: in memory or `.data/e2e` | never falls back to another database; refused on Vercel |
| Vercel Preview | none, or a separate one labelled `preview` | the build stops |
| Production | `PLANNER_DATABASE_URL` and `AUTH_DATABASE_URL`, set for Production only | the build stops and the previous version stays live |

Only a production deployment on Vercel counts as the live app; `next start` on a laptop does not.

| Command | What it does |
| --- | --- |
| `npm run db:check` | Checks the settings without connecting. Also runs before `npm run dev` and every Vercel build. |
| `npm run db:setup` | Creates or updates tables in a hosted development database. Refuses production. The embedded one sets itself up. |
| `npm run db:label -- development` | Labels a database (`development`, `preview` or `production`) after you type its name. |
| `npm run db:verify-backup -- file.dump` | Restores a dump into an empty local database and records that it worked. |
| `npm run db:migrate:production` | Lists pending production migrations. With `-- --apply --backup file.dump`, runs them after you type a confirmation. |

The app works with roles that see as little as possible. `db/roles.sql` describes and creates them. To prepare a new hosted database:

1. As its administrator, run `psql "<administrator address>" -f db/roles.sql`, then `alter role ... login` and `\password ...` in `psql`
   for each of the four roles. Do not create the roles in the Neon Console, where they may get more rights.
2. Label it, also as administrator: only the role that owns a database may do that.
3. Create the tables as `planner_migrator`.

For a development database, steps 2 and 3 are `db:label` and `db:setup` with that address in `MIGRATION_DATABASE_URL`, and its host in
`NON_PRODUCTION_DB_HOSTS`. For production, see below.

### Production migrations

Builds never change a database. Deploy only code that works with both the old and the new tables, and migrate by hand:

```bash
export PRODUCTION_NEON_BRANCH_ID=br-...    # the production branch id from the Neon Console
read -rs PRODUCTION_MIGRATION_URL && export PRODUCTION_MIGRATION_URL   # paste the administrator's direct address; it is not shown
npm run db:label -- production             # once per database

read -rs PRODUCTION_MIGRATION_URL          # now the direct address of planner_migrator
read -rs PRODUCTION_BACKUP_URL && export PRODUCTION_BACKUP_URL         # the direct address of planner_maintenance
npm run db:migrate:production              # shows what is pending
npm run db:migrate:production -- --apply   # the first time, on an empty database, no backup is needed

mkdir -p backups && pg_dump --format=custom --file=backups/before.dump "$PRODUCTION_BACKUP_URL"
createdb -h localhost -U postgres restore_check      # an empty database on this computer
RESTORE_CHECK_URL=postgres://postgres:...@localhost/restore_check npm run db:verify-backup -- backups/before.dump

npm run db:migrate:production -- --apply --backup backups/before.dump
unset PRODUCTION_MIGRATION_URL PRODUCTION_BACKUP_URL
```

The command checks the branch, the label, that the role owns the tables, the migration history, and that the backup is less than 24
hours old and was restored successfully. Only `planner_maintenance` can make backups, because every other role is kept from
seeing people's rows. Pending migrations run in one transaction: all succeed or none do. A dump and its local copy
hold private data: encrypt the dump before storing it elsewhere, and drop the local copy. `backups/` is ignored by Git.
`pg_dump` must be at least as new as the server.

Do not store these addresses in a file or in Vercel.

### Backups and recovery

Weekly once others use the app, and before every migration. Keep both files with a different provider than the database, and the
passphrase in a password manager, not beside them. Delete them after 35 days: the privacy page promises it.

```bash
day=$(date +%F)
pg_dump --format=custom --file=backups/$day.dump "$PRODUCTION_BACKUP_URL"
psql "$PRODUCTION_BACKUP_URL" -At -c "select id from deleted_accounts" > backups/$day-deleted.txt   # ids only
gpg --symmetric --cipher-algo AES256 backups/$day.dump      # keep the .gpg file, delete the plain one after checking it
RESTORE_CHECK_URL=... npm run db:verify-backup -- backups/$day.dump   # monthly, and before a migration
```

To recover, always into a new, empty database, never over the old one:

```bash
gpg --output restore.dump --decrypt backups/<day>.dump.gpg
psql "$NEW_ADMIN_URL" -f db/roles.sql -c "grant planner_migrator to current_user with inherit true, set true"
pg_restore --exit-on-error --single-transaction --dbname="$NEW_ADMIN_URL" restore.dump
psql "$NEW_ADMIN_URL" -c "revoke planner_migrator from current_user"
# As planner_auth: delete the accounts deleted since the dump. Use the newest list, from the old database if it can still be read.
psql "$NEW_AUTH_URL" -c "delete from users where id = any (string_to_array('$(paste -sd, deleted.txt)', ',')::uuid[])"
```

Then give the four roles passwords, label the database, and change the two addresses in Vercel.

## Tests

```bash
npm test                                          # rules and server actions, on an in-memory database
npx playwright install chromium-headless-shell    # once
npx next build && npm run test:e2e                # the built app in a browser, on a new database in .data/e2e
PG_BIN=... PGBOUNCER=... npm run test:server      # tests/multi and tests/planner on a real PostgreSQL behind PgBouncer
PG_BIN=... PGBOUNCER=... npm run test:recovery    # set up, back up, lose and recover a database with the commands below
```

`tests/planner/isolation.test.ts` lets two people use every page and every action, once with row-level security and once with only the
app's own filters. A new page or action without an entry there fails. `people.test.ts` does the same for the account and admin pages.

Tests use memory, `.data/e2e` or a throwaway server on this computer, so they cannot reach a hosted database.
The browser tests cover saving, security headers, accessibility (axe, both themes) and nine screen widths.

## Deploy to Vercel

1. Prepare a new, empty Neon project (see "Databases"). Never the one of the single-user app.
2. Push this folder to a GitHub repository and import it in Vercel (or run `npx vercel`).
3. Add environment variables in Vercel:
   - `PLANNER_DATABASE_URL` and `AUTH_DATABASE_URL` (pooled, one for each database role), for **Production only**
   - the four variables in "Google sign-in"
   - optional: `APP_TIMEZONE`, used until the browser has told its own; `PLANNER_DB_PIPELINE=1`, which only makes pages faster
   - remove `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `APP_PASSWORD`; the build stops while they are there
4. Set the Vercel function region next to the database (Singapore, `sin1`, for this Neon project).
5. Keep "Automatically expose System Environment Variables" on. Without it, the build stops, because it cannot tell production from preview.
6. Create the tables (see "Production migrations").
7. Invite yourself as the owner, with the address of `planner_migrator`: `npm run invite -- --production`. Then deploy.

Give previews no database, or a separate one with its host in `NON_PRODUCTION_DB_HOSTS` and the label `preview`. A preview build with
any other database stops.

## Install on your phone

- **iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu → Install app.

Installing needs HTTPS, so do it from the Vercel address (not a local network IP).
The app needs a connection; offline it shows a short notice and stores no planner data on the device.

## How things work

- **Login:** Google proves who someone is, and only invited, verified addresses get an account. A session lasts 30 days and is checked
  in the database on every request, so signing out or disabling an account works at once. Every page and action calls `requireUser()`.
- **Whose data:** pages and actions reach the planner only through `asUser()` in `db/planner.ts`. It takes the user from the session, filters
  every query with `mine(...)`, and PostgreSQL itself hides everyone else's rows. Someone else's id behaves like a missing record.
- **Welcome page:** shown once, before the first visit to Today. Name, year, word, currency, time zone, theme, habits and goal areas, or
  skip. What is offered is in `lib/starters.ts`.
- **Account page:** devices, feedback (10 a day), a download of everything stored about the person (`/export`), and deletion. Deleting
  needs a sign-in within the last 10 minutes and the typed address, and removes everything in one statement.
- **Admin page:** only for the owner; for everyone else it does not exist. It uses the sign-in role, which cannot read planner tables, so
  it can show accounts, invites and feedback, but never what anyone planned.
- **Signing out:** the login page loads itself anew when someone arrives from the planner, because the router keeps visited pages in
  memory and the Back button could show them (`components/forget-pages.tsx`).
- **Points:** task 10, priority 20, habit 5, goal sub-task 5, monthly review 50. A level is 100 points. The streak counts
  consecutive days on which you earned points. Undoing a tick takes its points back; deleting a finished task keeps them.
- **Priority:** one open priority at a time. The card shows it, or the one finished today if none is open. Setting a new one turns
  the old one into a normal to-do, and so does reopening a finished priority while another is open.
- **Goals:** progress is the share of sub-tasks done. A goal without sub-tasks is simply checked off or not.
- **Settings:** display name, planning year and its word, currency, time zone and dropdown lists. They, the theme and "Hide completed" belong
  to the account and follow it to every device. Goals, month themes and the word belong to a year; switching years hides the others and
  deletes nothing. A new currency changes only how amounts are shown. Records store the chosen text, so renaming or deleting an
  option leaves saved records as they are.
- **Today:** press `N` to add a to-do. Unfinished to-dos carry over with their original date. The hiker climbs the trail with the share of today's to-dos and habits done. Habit icons are guessed from the name.
- **Content:** a board with one column per status, in the order set in Settings.
- **Reset card:** during the first 7 days of a month it still refers to the previous month.
- **Dates:** "today" follows the time zone chosen in Settings, or your device's if none is chosen, and an open page moves on by itself at midnight. A habit ticked just after
  midnight on a page still showing yesterday counts for yesterday.
- **Failed saves:** the change is put back and a message appears. Use `useSave` instead of `useTransition` for anything that saves.
- **Look:** card, input and scenery strength are CSS variables at the top of `app/globals.css`, with three levels chosen per page in
  `components/scene-mood.tsx`.
- **Security headers:** `proxy.ts` sends a content security policy with a new nonce for each request, so every page is rendered on
  request. An inline script needs that nonce, or its hash in the policy.

## Project layout

| Path | What is in it |
| --- | --- |
| `app/(app)/` | one folder per tab |
| `app/actions.ts` | all planner actions; `account-actions.ts` and `admin-actions.ts` for people |
| `lib/resources.ts` | form fields for journal, goals, money and the other record types |
| `db/planner.ts` | `asUser()`, the only way to planner data |
| `db/people.ts` | `asPerson()` and `asOwner()`, for accounts, invites and feedback |
| `db/planner-schema.ts`, `db/auth-schema.ts`, `drizzle-multi/` | tables and their migrations (after changes: `npm run db:generate`; production: see "Databases") |
| `proxy.ts` | redirects signed-out visitors to the login page and sets the content security policy |
| `tests/` | `unit`, `db` (commands), `multi` (accounts, roles, access rules), `planner` (actions, two-user isolation) and `e2e` (browser) |
| `scripts/make-icons.mjs` | placeholder icons (`npm run icons`) |

`npm run build` runs lint, the type check and the production build.
