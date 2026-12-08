# UI plan

Two surfaces share one backend: the Telegram bot for capturing and drafting, and a companion app
for reviewing, tracking and settings. The app runs as a Telegram Mini App and as a web dashboard.

## Proposed stack for the app

| Part          | Choice                                                                                                                                                                                         | Why                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| App           | React 19, TypeScript strict, Vite                                                                                                                                                              | Fast builds, static output that the existing server can serve.              |
| Styling       | Tailwind CSS v4 on the CSS variable tokens in DESIGN_SYSTEM.md                                                                                                                                 | Tokens in one place, light, dark and Telegram themes by swapping variables. |
| Components    | Own small set on Radix primitives (Dialog, Tabs, Select, Tooltip)                                                                                                                              | Accessible behaviour without a generic template look.                       |
| Motion, icons | Framer Motion, Lucide                                                                                                                                                                          | As set in the design system.                                                |
| Data          | TanStack Query                                                                                                                                                                                 | Caching, retries, optimistic status changes.                                |
| Kanban        | dnd-kit                                                                                                                                                                                        | Keyboard-accessible drag and drop.                                          |
| Charts        | Recharts                                                                                                                                                                                       | Small, themeable, enough for weekly bars and rates.                         |
| Telegram      | `@telegram-apps/sdk`                                                                                                                                                                           | Theme params, back button, haptics, safe areas.                             |
| API           | Hono on the existing Node server, under `/api`                                                                                                                                                 | Same Render service, same Zod schemas and repository code.                  |
| Auth          | Mini App: verify Telegram `initData` (HMAC with the bot token). Web: Telegram Login Widget, same check. Both must match `OWNER_TELEGRAM_ID`, then a signed HttpOnly session cookie for 7 days. | No passwords, no public sign-up.                                            |
| Tests         | Vitest for logic, Playwright for tracker, detail, follow-ups and settings                                                                                                                      | As in the plan.                                                             |

Everything is served from the existing Render service: `/telegram/webhook`, `/api/*`, `/app/*` (the
built app), `/` (landing), `/case-study`, `/healthz`.

## Bot conversation design

### First contact (/start)

```
SnapApply turns a job post, a profile or any message into a reply in your voice.

1. Send a screenshot, pasted text or a job link.
2. Check what I understood and the quality report.
3. Copy the message, or change it with a button.

[Open app]   [Try an example]
```

"Try an example" runs a fictional post, so the flow can be seen without real data.

### Processing: one message, edited in place

```
Reading the job post…        ●○○○
Matching your experience…    ●●○○
Writing in your style…       ●●●○
Checking quality…            ●●●●
```

The same message then becomes the result card. If a question is needed, the status message
becomes the question with answer buttons ("Yes, that's right", "Skip").

### Result card

```
Senior Flutter Developer · Northwind Apps
Upwork proposal · fit 78/100
+ Two Flutter apps shipped
+ Built an AI WhatsApp sales agent
– No Firebase in your profile

[message in a copyable block]

Quality  truth ✓  banned phrases ✓  length ✓ fixed  required code ✓
```

Buttons, in two rows plus one:
`Shorter` `More formal` `Regenerate`
`Email version` `Cover letter` `Gmail draft`
`Copy` `Mark as sent` `Open in app`

For general requests (not a job), the header shows who the message is for, with no fit score.

### Errors

| Case                     | Message                                                                     | Buttons       |
| ------------------------ | --------------------------------------------------------------------------- | ------------- |
| Unreadable image         | "I couldn't read that screenshot. Try a sharper one, or send it as a file." | Retry         |
| Not a job and no request | "I couldn't find a job post or a request. Tell me what you want to write."  | Example       |
| Model or network problem | "The writing service didn't answer. Your post is saved."                    | Retry         |
| Budget reached           | "This month's AI budget is used up. Raise it in Settings."                  | Open settings |

### Reminders

- Follow-up due: job, days since sent, a ready follow-up draft, with Send as is, Edit, Snooze 3 days, Stop.
- Interview tomorrow: time, company, a short prep note, with Open in app.

## App screens

Navigation: bottom tabs on mobile (Tracker, Follow-ups, Stats, More), sidebar on desktop
(Tracker, Follow-ups, Interviews, Stats, Evals, Profile, Settings).

Every screen has a skeleton loading state, an empty state with one useful action, an inline
error with Retry, and a toast for success.

1. **Tracker.** Kanban by status (drafted, sent, replied, interview, offer, rejected) and a list view.
   Search, filters by platform and date. Drag to change status, plus a "Move to" menu.
   Empty state: "No applications yet. Send a post to the bot." with an Open Telegram button.
2. **Application detail.** Original screenshot from private storage via a short-lived signed URL,
   extracted details, every message version with a diff toggle and copy, quality report per version,
   timeline (drafted, sent, follow-ups, replies, interview), notes, next follow-up date.
3. **Stats.** Applications per week, reply and interview rates by platform and job type, which
   message styles got replies, date range picker. Numbers in tabular mono.
4. **Follow-ups.** Overdue, due today and upcoming. One tap opens the ready draft to copy, or
   snoozes. "Send" means copy and mark as followed up, because the app never sends anything itself.
5. **Interviews.** Upcoming list, add date and time, Google Calendar sync, prep note from the post and
   profile (one model call, shown with its cost).
6. **Profile and style.** Editors for me.md, style.md, proofs.md and banned phrases, Markdown with
   preview. `[VERIFY]` lines highlighted as not usable. A "how it will sound" preview drafts a
   short sample message on demand (one model call, so it runs only when the button is pressed).
7. **Settings.** Gmail connection, CV files (several versions, one default), reminder timing,
   default tone, languages, monthly AI budget, model per step.
8. **Export.** CSV download, Google Sheets export, full data export (JSON) and delete everything.
9. **Evals.** Latest run: extraction accuracy, style compliance, truth-check catch rate, false
   alarms, cost and time, trend over runs, fixture table with pass and fail.
10. **Cost.** Spend per application, week and month, budget bar, calls by model and step.

## Demo mode

A separate demo profile ("Sam Okello", fictional) and synthetic applications. A visible "Demo"
badge in the app header and on every bot result. No real profile, Gmail, CV or keys are read in
demo mode, and emails, IDs and keys are masked on screen.

## Milestones (stop after each for your go)

1. Bot UX: onboarding, live status message, result card, quality report, error retry.
2. Design system and app shell: tokens, auth, layout, navigation, Telegram theme.
3. Tracker and detail.
4. Follow-ups and interviews.
5. Stats.
6. Profile and settings.
7. Evals and cost.
8. Integrations (Gmail, Calendar, Sheets, webhooks) and reliability.
9. Demo mode.
10. Landing and case study pages, ARCHITECTURE.md.
11. Polish, Playwright, README, DEMO_SCRIPT.md.
