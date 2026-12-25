# Berkeley Rides

Berkeley students share rides to off-campus events and split the fare.

- Live site: https://berkeleyrides.netlify.app
- Demo, no account needed: https://berkeleyrides.netlify.app/demo

## Run it

```sh
npm install
npm run dev        # http://localhost:8080
```

`.env.production` holds the public Supabase address and key. To run against
another project, copy `.env.example` to `.env.local` and fill it in. The demo
needs neither: open http://localhost:8080/demo.

| Command | What it does |
| --- | --- |
| `npm run build` | Production build into `dist/` |
| `npm run typecheck` | Type check |
| `npm run refresh-events` | Updates the bundled copy of the Haas calendar |

## How it fits together

- `src/`: React, TypeScript, Tailwind and shadcn/ui. Every ride action (join,
  leave, cancel, pay) goes through `src/lib/rides.ts`.
- `src/demo/`: the demo. The same screens run on made-up data held in the
  browser tab, so it works even when the database is down. `engine.ts` answers
  the app's queries, `seed.ts` holds the people and rides, `companions.ts` makes
  the others react.
- `supabase/migrations/`: tables, access rules and triggers. The database decides
  who sees what: berkeley.edu accounts see all rides, guests see the ride they
  were invited to, everyone else sees nothing.
- `supabase/functions/`: email and invite links, and the admin AI insights.
- `netlify/functions/`: `haas-events` serves the public Haas calendar.
  `keep-awake` runs four times a day, so the free Supabase plan does not pause
  the database, and it opens the "Who came?" check after each ride.

## Deploy

Netlify builds and publishes every push to `main`.

If a change adds files to `supabase/migrations/`, run them first, oldest first,
in the Supabase SQL editor. The ones from December 2026 are safe to run twice.
Functions go out with `supabase functions deploy <name>`.

## Optional settings

Set these as Supabase function secrets:

| Secret | Needed for |
| --- | --- |
| `RESEND_API_KEY` | Emails about rides and invites. Without it the app only uses the bell. |
| `EMAIL_FROM` | The sender. It has to be on a domain verified in Resend. |
| `ANTHROPIC_API_KEY` | The AI Insights tab in the admin dashboard |
| `FRONTEND_URL` | The site's address, if it moves away from berkeleyrides.netlify.app |
