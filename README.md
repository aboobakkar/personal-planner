# 2027 Life Planner

A private, single-user planner you can install on your phone and laptop.
Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL.

## Run locally

```bash
npm install
cp .env.example .env     # skip if .env already exists; set APP_PASSWORD and AUTH_SECRET
npm run dev              # http://localhost:3000
```

With `DATABASE_URL` empty, the app uses an embedded Postgres in `.data/` and creates the tables and
starter habits on first use.

When `DATABASE_URL` is set (as after `neon env pull`), **local runs use that database**. Run
`npm run db:setup` after changing the schema. With the embedded database, stop the dev server before running it.

Check which database `DATABASE_URL` in `.env` points at before you start: with the production branch there, local clicks change
real data. A Neon development branch, or an empty value, avoids that.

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
   - `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct, used for migrations)
   - `APP_PASSWORD` (use a long one: the site is on the public internet)
   - `AUTH_SECRET` (`openssl rand -hex 32`)
   - optional: `APP_TIMEZONE`, `APP_CURRENCY`, `APP_NAME_GREETING`
4. Set the Vercel function region next to the database (Singapore, `sin1`, for this Neon project).
5. Deploy. The `vercel-build` script creates the tables and then builds.

Preview deployments use whatever `DATABASE_URL` you give them, so give them a separate database or none.

## Install on your phone

- **iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu → Install app.

Installing needs HTTPS, so do it from the Vercel address (not a local network IP).
The app needs a connection; offline it shows a short notice and stores no planner data on the device.

## How things work

- **Login:** the PIN sets a signed HTTP-only cookie for 30 days. Changing `APP_PASSWORD` signs out every
  device. Five wrong tries per address are allowed every 15 minutes, and 30 overall for devices that have never signed in. A device
  that has signed in before is exempt from the overall limit, so strangers cannot lock you out.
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
| `db/schema.ts` | tables (after changes: `npm run db:generate`, then `npm run db:setup`) |
| `proxy.ts` | redirects signed-out visitors to the login page and sets the content security policy |
| `tests/` | `unit`, `db` (server actions) and `e2e` (browser) |
| `scripts/make-icons.mjs` | placeholder icons (`npm run icons`) |

`npm run build` runs lint, the type check and the production build.
