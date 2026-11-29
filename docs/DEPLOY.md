# Deploying to Render

The bot runs as one web service. Telegram calls its webhook, and a timer inside the
same process sends follow-up reminders.

## Before the first deploy

1. The Supabase project has both files in `supabase/migrations/` applied.
2. Your profile is in the database (the server has no profile files):
   ```bash
   npm run profile:push
   ```
3. `npm run db:check` passes.
4. The code is pushed to a GitHub repository.

## Create the service

1. In Render choose **New → Blueprint** and connect the repository. Render reads
   `render.yaml`.
2. Enter the values it asks for. Copy each one from your local `.env`:
   `TELEGRAM_BOT_TOKEN`, `OWNER_TELEGRAM_ID`, `TELEGRAM_WEBHOOK_SECRET`,
   `OPENROUTER_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
3. Deploy. On start the server registers the Telegram webhook itself, using the URL
   Render provides.
4. Check `https://<your-service>.onrender.com/healthz` shows `ok`, then send the bot
   `/start`.

## Keep it awake (free plan)

A free service sleeps after 15 minutes without traffic, which delays replies and stops
reminders. Add an UptimeRobot **HTTP(s)** monitor:

- URL: `https://<your-service>.onrender.com/healthz`
- Interval: 5 minutes

Limits of this setup:

- Free instance hours are shared by every free service in the Render workspace. One
  service running all month fits; a second one does not.
- Render may restart a free service at any time. Jobs and drafts are in the database,
  but a question the bot was waiting on you to answer is forgotten.
- For no sleeping and no shared hours, change `plan: free` to `plan: starter` in
  `render.yaml`.

## Day to day

| Task                                     | Command                                      |
| ---------------------------------------- | -------------------------------------------- |
| Change your facts, proofs or style rules | edit `profile/`, then `npm run profile:push` |
| Bring back samples you added in Telegram | `npm run profile:pull`                       |
| Ship a code change                       | push to `main`; Render redeploys             |

Do not run `npm run dev` while the service is live: long polling would disconnect it.
The command refuses unless you set `TAKE_OVER_LIVE_BOT=1`. Afterwards, restart the
service in Render to restore the webhook.

## If something is wrong

- **Bot silent:** open the service logs in Render. A missing setting is named at startup.
- **"The database is not ready":** run the migrations on the Supabase project.
- **"No confirmed facts":** run `npm run profile:push`.
- **Model errors:** check the remaining credit or limit on the OpenRouter key.
