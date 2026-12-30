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
starter habits on first use. To run the setup by hand: `npm run db:setup` (stop the dev server first).

## Deploy to Vercel

1. Create a free database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy its
   **pooled** connection string.
2. Push this folder to a GitHub repository and import it in Vercel (or run `npx vercel`).
3. Add environment variables in Vercel:
   - `DATABASE_URL`
   - `APP_PASSWORD` (use a long one: the site is on the public internet)
   - `AUTH_SECRET` (`openssl rand -hex 32`)
   - optional: `APP_TIMEZONE`, `APP_CURRENCY`, `APP_NAME_GREETING`
4. Deploy. The `vercel-build` script creates the tables and then builds.

Preview deployments use whatever `DATABASE_URL` you give them, so give them a separate database or none.

## Install on your phone

- **iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu → Install app.

Installing needs HTTPS, so do it from the Vercel address (not a local network IP).
The app needs a connection; offline it shows a short notice and stores no planner data on the device.

## How things work

- **Login:** the PIN sets a signed HTTP-only cookie for 30 days. Changing `APP_PASSWORD` signs out every
  device. Five wrong tries per address (30 overall) are allowed every 15 minutes.
- **Points:** task 10, priority 20, habit 5, monthly review 50. A level is 100 points. The streak counts
  consecutive days on which you earned points.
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
