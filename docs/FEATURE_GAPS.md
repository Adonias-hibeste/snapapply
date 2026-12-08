# Feature gaps

An audit of SnapApply as it runs today, against the plan for a finished product. Each gap says
what exists, what is missing and what it would take.

## What works today

- Private Telegram bot on Render (webhook, secret header, owner-only allowlist, duplicate-update guard).
- Screenshots (up to 8, albums), pasted text and short requests for any kind of message.
- Extraction to a checked JSON shape, with questions back when a value is unclear.
- Drafts per channel (LinkedIn note and message, email, Upwork, chat, form answers, follow-ups,
  replies, general messages), code checks, a model truth review and up to two fix rounds.
- Buttons: Shorter, Warmer, More formal, More confident, Email version, LinkedIn version,
  Regenerate, Copy (only up to 256 characters), Mark as sent.
- Tracking: /log, /stats, /followups, /settings, daily follow-up reminders with snooze.
- Profile from the database, /profile, /style, /addsample, /final.
- Supabase storage, cost per model call, 139 unit tests, CI, evals run by hand.

## Bot experience

| Area                                       | Today                                                                                         | Gap                                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| /start                                     | One line: "Hi Adonias. Send me a job post."                                                   | No onboarding, no guide, no app button. It also still says "job post" although any request works.                                |
| Progress                                   | Separate messages: "Reading the post...", "Writing...", then the result.                      | One status message edited in place through each stage.                                                                           |
| Result                                     | Understood card, then the draft, then notes.                                                  | One result card: title, company, platform, fit score with reasons, message, quality report.                                      |
| Quality report                             | Only failures that are left are shown.                                                        | Show each check as passed or fixed, so the work is visible.                                                                      |
| Fit score                                  | None.                                                                                         | New: score and reasons from the post's requirements against confirmed facts. Needs a model call or a rule-based match (cheaper). |
| Buttons                                    | No Cover letter, Gmail draft or Open in app.                                                  | Add those three once the features behind them exist.                                                                             |
| Copy                                       | Telegram limits the copy button to 256 characters, so long drafts rely on the copyable block. | Keep the block, and add "Open in app" for one-tap copy of long drafts.                                                           |
| Errors                                     | Plain text with the reason in brackets.                                                       | Friendly wording plus a Retry button that reruns the last input.                                                                 |
| Links                                      | A job link (URL only) is treated as text.                                                     | Fetch the page and read it. Many job boards block bots or need a login, so this works for some sites only.                       |
| /help, /log, /stats, /followups, /settings | Work, mostly text.                                                                            | Consistent layout and buttons on every list.                                                                                     |
| Interview reminders                        | None.                                                                                         | Needs an interview date on a job and a reminder like the follow-up one.                                                          |
| Wording                                    | Some messages still use contractions from the old style.                                      | Review every bot message once for tone.                                                                                          |

## Companion app

Nothing exists yet. Every screen in UI_PLAN.md is new work: tracker, detail, stats, follow-ups,
interviews, profile and style editor, settings, export.

## Client-facing proof

| Area         | Today                                                                               | Gap                                                                                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evals        | `pnpm eval` by hand, report in a file, numbers in docs/EVALS.md.                    | A dashboard page, and a cheap CI step. Running live model evals on every push costs real money, so CI should score recorded outputs, with the live run kept manual or weekly. |
| Cost         | Recorded per call. /stats shows nothing about money.                                | Cost per application, week and month, a monthly budget with a Telegram alert, routing visible in settings.                                                                    |
| Reliability  | Retries on model calls, duplicate-update guard, /healthz, one-task queue in memory. | Rate limiting, a durable queue (jobs survive a restart), error monitoring, a status page.                                                                                     |
| Security     | Owner-only bot, RLS on every table, redacted logs, secrets in env vars.             | Data export and delete, a `user_id` on every table for multi-user isolation (a schema change, needs your approval).                                                           |
| Multilingual | Extraction reads Amharic. Drafts are English.                                       | Draft in the post's language when asked, UI strings in one file.                                                                                                              |

## Integrations

| Integration       | Today                               | Gap                                                                                          |
| ----------------- | ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Gmail drafts      | Not built. Milestone 6 was skipped. | Google Cloud project, OAuth consent, `gmail.compose` scope only, CV from the private bucket. |
| Google Calendar   | None.                               | Same Google sign-in, events for interviews.                                                  |
| Google Sheets     | None.                               | Export to a sheet. CSV export needs no Google at all.                                        |
| Outgoing webhooks | None.                               | Signed POST on status changes, works with n8n, Zapier and Make.                              |

## Demo, landing and docs

- Demo mode: a fictional persona exists only in `evals/profile/`. No demo data or demo switch.
- Landing page and case study page: none. docs/CASE_STUDY.md exists as Markdown.
- docs/ARCHITECTURE.md: none. The README has a Mermaid diagram.
- Playwright tests: none.

## Things to decide before building

1. **Style rules.** The plan says the style rules stay as they are, but on 6 December you changed them to
   correct punctuation and a friendly, professional tone. That change is live and stays unless you say
   otherwise.
2. **Gmail.** The plan assumes Gmail drafts exist. They do not. Building them needs the Google sign-in
   steps you planned earlier.
3. **Cost.** Fit scores, cover letters and interview prep notes each add model calls. At about one cent
   per job today, these could double it. The OpenRouter balance is about $1.70.
4. **Multi-user schema.** Adding `user_id` everywhere is a schema rewrite. Public sign-up stays off.
5. **Hosting.** Render free plan sleeps without traffic and has limited hours. One service can serve
   the bot, the API and the app, but a paid plan avoids cold starts during a demo.
