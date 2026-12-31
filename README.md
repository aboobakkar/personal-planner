# 2027 Life Planner

A private, single-user planner you can install on your phone and laptop.
Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL.

## Run locally

```bash
npm install
cp .env.example .env     # skip if .env already exists; then see "Google sign-in"
npm run dev              # http://localhost:3000
```

With `DATABASE_URL` empty, the app uses an embedded Postgres in `.data/` and creates the tables and
starter habits on first use.

On this branch, sign-in uses Google and the planner itself is closed: everyone who signs in lands on a welcome page. Step 6 of
`MULTI_USER_IMPLEMENTATION_PLAN.md` opens it, with each user's own data. `main` still has the single-user planner with its PIN.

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

## Databases

Local runs, tests and previews are kept away from production by two checks. Both must pass before anything else happens:

1. **Address:** outside the live app, a hosted database is refused unless its host is in `NON_PRODUCTION_DB_HOSTS`. It is also
   refused when `NEON_BRANCH` says production, or when the pooled and direct addresses lead to different databases.
2. **Label:** the database itself says what it is for. One without a label counts as production. On Neon, a label also names its
   branch, so a label copied into a new branch does not count.

| Environment | Database | If the setting is missing or wrong |
| --- | --- | --- |
| Local development | embedded in `.data/`, or a labelled development database | embedded is used, or the start is refused |
| Automated tests | `PLANNER_TEST_DB` only: in memory or `.data/e2e` | never falls back to another database; refused on Vercel |
| Vercel Preview | none, or a separate one labelled `preview` | the build stops |
| Production | `DATABASE_URL` set for Production only | the build stops and the previous version stays live |

Only a production deployment on Vercel counts as the live app; `next start` on a laptop does not.

| Command | What it does |
| --- | --- |
| `npm run db:check` | Checks the settings without connecting. Also runs before `npm run dev` and every Vercel build. |
| `npm run db:setup` | Creates or updates tables in a development database. Refuses production. |
| `npm run db:label -- development` | Labels a database (`development`, `preview` or `production`) after you type its name. |
| `npm run db:verify-backup -- file.dump` | Restores a dump into an empty local database and records that it worked. |
| `npm run db:migrate:production` | Lists pending production migrations. With `-- --apply --backup file.dump`, runs them after you type a confirmation. |

To use a Neon development branch, set both addresses and `NON_PRODUCTION_DB_HOSTS` in `.env`, then run `db:label` and `db:setup`.
`neon env pull` can write production addresses into `.env`; the checks refuse them. With the embedded database, stop the dev
server before running `db:setup`.

### Production migrations

Builds never change a database. Deploy only code that works with both the old and the new tables, and migrate by hand:

```bash
read -rs PRODUCTION_MIGRATION_URL && export PRODUCTION_MIGRATION_URL   # paste the direct address; it is not shown
export PRODUCTION_NEON_BRANCH_ID=br-...    # the production branch id from the Neon Console
npm run db:label -- production             # once per database
npm run db:migrate:production              # shows what is pending

mkdir -p backups && pg_dump --format=custom --file=backups/before.dump "$PRODUCTION_MIGRATION_URL"
createdb -h localhost -U postgres restore_check      # an empty database on this computer
RESTORE_CHECK_URL=postgres://postgres:...@localhost/restore_check npm run db:verify-backup -- backups/before.dump

npm run db:migrate:production -- --apply --backup backups/before.dump
unset PRODUCTION_MIGRATION_URL
```

The command checks the branch, the label, that the role owns the tables, the migration history, and that the backup is less than 24
hours old and was restored successfully. Pending migrations run in one transaction: all succeed or none do. A dump and its local copy
hold private data: encrypt the dump before storing it elsewhere, and drop the local copy. `backups/` is ignored by Git.
`pg_dump` must be at least as new as the server.

Do not store that address in a file or in Vercel.

## Tests

```bash
npm test                                          # rules and server actions, on an in-memory database
npx playwright install chromium-headless-shell    # once
npx next build && npm run test:e2e                # the built app in a browser, on a new database in .data/e2e
```

Both set `PLANNER_TEST_DB`, which overrides every connection string, so tests cannot reach a hosted database.
The browser tests cover saving, security headers, accessibility (axe, both themes) and nine screen widths.

## Deploy to Vercel

1. This project is linked to a Neon project (`neon.ts`, `.neon`). `neon env pull` writes the connection
   strings into `.env`. Another Postgres (such as Supabase) works too.
2. Push this folder to a GitHub repository and import it in Vercel (or run `npx vercel`).
3. Add environment variables in Vercel:
   - `DATABASE_URL` (pooled), for **Production only**
   - `PLANNER_DATABASE_URL` and `AUTH_DATABASE_URL` (pooled, one for each database role), for **Production only**
   - the four variables in "Google sign-in"
   - optional: `APP_TIMEZONE`, `APP_CURRENCY`, `APP_NAME_GREETING`
4. Set the Vercel function region next to the database (Singapore, `sin1`, for this Neon project).
5. Keep "Automatically expose System Environment Variables" on. Without it, the build stops, because it cannot tell production from preview.
6. Create the tables (see "Production migrations"), then deploy.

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
- **Points:** task 10, priority 20, habit 5, goal sub-task 5, monthly review 50. A level is 100 points. The streak counts
  consecutive days on which you earned points. Undoing a tick takes its points back; deleting a finished task keeps them.
- **Priority:** one open priority at a time. The card shows it, or the one finished today if none is open. Setting a new one turns
  the old one into a normal to-do, and so does reopening a finished priority while another is open.
- **Goals:** progress is the share of sub-tasks done. A goal without sub-tasks is simply checked off or not.
- **Settings:** dropdown lists, display name and word of the year. Records store the chosen text, so renaming or deleting an
  option leaves saved records as they are.
- **Today:** press `N` to add a to-do. Unfinished to-dos carry over with their original date. The hiker climbs the trail with the share of today's to-dos and habits done. Habit icons are guessed from the name.
- **Content:** a board with one column per status, in the order set in Settings.
- **Reset card:** during the first 7 days of a month it still refers to the previous month.
- **Dates:** "today" follows your device's time zone, and an open page moves on by itself at midnight. A habit ticked just after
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
| `app/actions.ts` | all server actions |
| `lib/resources.ts` | form fields for journal, goals, money and the other record types |
| `db/planner-schema.ts`, `db/auth-schema.ts`, `drizzle-multi/` | the coming multi-user schema, used only by `tests/multi` so far (after changes: `npm run db:generate:multi`) |
| `db/schema.ts` | tables (after changes: `npm run db:generate`, then `npm run db:setup`; production: see "Databases") |
| `proxy.ts` | redirects signed-out visitors to the login page and sets the content security policy |
| `tests/` | `unit`, `db` (server actions) and `e2e` (browser) |
| `scripts/make-icons.mjs` | placeholder icons (`npm run icons`) |

`npm run build` runs lint, the type check and the production build.
