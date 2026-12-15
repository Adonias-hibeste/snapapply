# Deploying Applyvue

Three hosts, all on free plans until two paying clients (ADR 0005):

| Host     | Runs                                                        | Config                 |
| -------- | ----------------------------------------------------------- | ---------------------- |
| Vercel   | the web app (`apps/web`)                                    | `apps/web/vercel.json` |
| Render   | the Telegram bot, with the background worker in its process | `render.yaml`          |
| Supabase | Postgres, Auth and Storage (the v1 project)                 | `packages/db/v1`       |

Every push and every change to a hosted service is approved by the owner first. Secrets go
into each host's dashboard and the local `.env`, never into the repository.

## 1. Before anything is hosted

1. Locally, everything passes: `pnpm lint`, `pnpm format:check`, `pnpm test`,
   `pnpm db:v1:test`, `pnpm --filter @applyvue/web e2e`.
2. Reset the v1 database password in Supabase (Project settings, Database) and put the new
   connection string in `SUPABASE_V1_DB_URL` in the local `.env`. Use the session pooler
   address (port 5432): the worker keeps a listening connection.
3. Push the code to GitHub. Then run the CI workflow by hand with **update screenshots**
   ticked, download the `playwright-report` artifact, add its `*-linux.png` files under
   `apps/web/e2e/` and commit them; from then on the browser job compares against them.

## 2. Database (Supabase)

```bash
supabase db push --workdir packages/db/v1 --db-url "$SUPABASE_V1_DB_URL" --dry-run
pnpm db:v1:push
```

Read the dry run's list first: it should name only migrations not yet on the project. The
storage buckets, functions and row-level security all come from the migrations.

Then give the owner's own workspace Pro, so plan limits never block real work (SQL editor):

```sql
insert into public.subscriptions (workspace_id, plan, status, current_period_end)
select m.workspace_id, 'pro', 'active', now() + interval '10 years'
from public.members m join auth.users u on u.id = m.user_id
where u.email = '<owner email>'
on conflict (workspace_id) do update set plan = 'pro', status = 'active';
```

Auth settings (Authentication, URL configuration and providers):

- Site URL: the web app's address, for example `https://applyvue.vercel.app`.
- Redirect URLs: `https://<web address>/auth/callback` (and the Vercel preview pattern if
  previews should sign in).
- Google provider: the same callback in the Google Cloud console.
- SMTP: Resend, so sign-in links come from the app's domain; keep the email rate limit low.

## 3. Web app (Vercel)

Import the repository, set **Root Directory** to `apps/web`, and leave the build settings to
`vercel.json` (it installs and builds from the repository root so the shared packages are
built first). Environment variables (Production):

| Variable                                                                                                                      | Value                                                   |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `SUPABASE_V1_URL`, `SUPABASE_V1_PUBLISHABLE_KEY`, `SUPABASE_V1_SECRET_KEY`                                                    | from Supabase (API keys)                                |
| `APP_URL`                                                                                                                     | the web address, `https://…`                            |
| `SHARE_LINK_SECRET`                                                                                                           | 32+ random bytes; never change it (it breaks old links) |
| `OPENROUTER_API_KEY`, `MODEL_QUICK`                                                                                           | OpenRouter key; model for quick edits and deal AI       |
| `RESEND_API_KEY`, `MAIL_FROM`, `SUPPORT_EMAIL`                                                                                | Resend key and a verified sender                        |
| `LEGAL_NAME`, `LEGAL_COUNTRY`                                                                                                 | who runs Applyvue and the governing law (Terms)         |
| `PADDLE_ENV`, `PADDLE_API_KEY`, `PADDLE_CLIENT_TOKEN`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_MONTHLY`, `PADDLE_PRICE_YEARLY` | sandbox first, live after Paddle approves               |
| `TELEGRAM_BOT_USERNAME`                                                                                                       | for the Link Telegram button                            |
| `DEMO_MODE`                                                                                                                   | `on` for the public demo                                |

In Paddle, point the notification destination at `https://<web address>/api/billing/paddle`.

## 4. Bot and worker (Render)

The service was made from `render.yaml` (New, Blueprint). After a change to the file, open the
Blueprint and **Sync**; Render asks for any new `sync: false` values. The v1 ones are
`SUPABASE_V1_URL`, `SUPABASE_V1_SECRET_KEY`, `SUPABASE_V1_DB_URL` (the new password),
`APPLYVUE_WEB_URL`, `RESEND_API_KEY` and `MAIL_FROM`. The build downloads headless Chrome into
`.chrome` for signed PDFs; `CHROMIUM_PATH` in `render.yaml` points at it and must change with
`puppeteer-core`'s version.

Check `https://<service>.onrender.com/healthz` shows `ok`, then message the bot.

Free plan notes: the service sleeps after 15 idle minutes and wakes on the next Telegram
message or health check (an uptime pinger on `/healthz` every 5 minutes keeps it awake, within
the free hours). Restarts are safe: jobs live in Postgres and the worker scans for anything
missed every minute.

## 5. After the deploy

- Sign in by email and with Google; turn on an authenticator app and sign in again.
- Open `/demo`, look around, and sign a shared deal as the client: the code shows on the page,
  and the signed PDF appears within two minutes (that proves Chrome works on Render).
- Send a proposal email to yourself; open a proof link in a private window.
- Run the smoke test against production:
  `docker run --rm -i -e BASE_URL=https://<web address> grafana/k6:0.57.0 run - < apps/web/load/smoke.js`
- Watch the Render and Vercel logs for errors for a day.

## If something is wrong

- **Sign-in links don't arrive:** Supabase Auth logs; check SMTP and the redirect URLs.
- **"Couldn't start" on AI features:** the OpenRouter key's credit and limit.
- **Signed PDF stays "making":** Render logs for `pdf`; if Chrome can't start, the deal still
  works and Retry is on the deal pack; switch the service to Docker with a Chromium package.
- **Bot silent:** Render logs; a missing setting is named at startup.
- **Roll back:** redeploy the previous build in Vercel or Render. Database migrations only add;
  the old service and database stay until v1 has run well for a while.
