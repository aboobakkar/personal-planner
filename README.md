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
  device. Five wrong tries per address (30 overall) are allowed every 15 minutes.
- **Points:** task 10, priority 20, habit 5, goal sub-task 5, monthly review 50. A level is 100 points. The streak counts
  consecutive days on which you earned points.
- **Goals:** progress is the share of sub-tasks done. A goal without sub-tasks is simply checked off or not.
- **Settings:** dropdown lists, display name and word of the year. Records store the chosen text, so renaming or deleting an
  option leaves saved records as they are.
- **Today:** the hiker climbs the trail with the share of today's to-dos and habits done. Habit icons are guessed from the name.
- **Content:** a board with one column per status, in the order set in Settings.
- **Reset card:** during the first 7 days of a month it still refers to the previous month.
- **Dates:** "today" follows your device's time zone.

## Project layout

| Path | What is in it |
| --- | --- |
| `app/(app)/` | one folder per tab |
| `app/actions.ts` | all server actions |
| `lib/resources.ts` | form fields for journal, goals, money and the other record types |
| `db/schema.ts` | tables (after changes: `npm run db:generate`, then `npm run db:setup`) |
| `proxy.ts` | redirects signed-out visitors to the login page |
| `scripts/make-icons.mjs` | placeholder icons (`npm run icons`) |

`npm run build` runs lint, the type check and the production build.
