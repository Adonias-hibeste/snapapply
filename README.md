# SnapApply

A private Telegram assistant that turns a job post (screenshots or text) into an
application written the way its owner writes. It drafts; a person sends.

## What it does

- Reads screenshots or pasted text into structured fields, copying emails and codes
  exactly, and asks when something is missing or unreadable.
- Drafts for LinkedIn notes and messages, email, Upwork, recruiter chats, application
  forms, follow-ups and replies.
- Uses only confirmed facts from the owner's profile. Requirements the owner does not
  meet are reported privately, never claimed.
- Checks every draft before showing it: banned phrases, length, required codes and
  answers, links, amounts and numbers, plus a model review for unsupported claims.
  Failures are rewritten up to twice.
- Refines by button or chat, learns from edited versions, logs applications, and asks
  about follow-ups.

It never sends anything to anyone but its owner, and ignores every other Telegram user.

## How it works

```
screenshot or text → extract → clarify → draft → check ⟲ → deliver → log → remind
```

TypeScript, grammY, OpenRouter (zero-data-retention hosts only), Zod, Supabase, Vitest,
Render.

| Folder         | Contents                                           |
| -------------- | -------------------------------------------------- |
| `src/pipeline` | extraction, drafting, truth review, checklist      |
| `src/checks`   | rules enforced in code                             |
| `src/bot`      | Telegram handlers, buttons, tracking               |
| `src/profile`  | profile parsing and sync                           |
| `src/db`       | storage interface, Supabase and in-memory versions |
| `evals`        | fictional job posts and model evaluation scripts   |

## Run it

Needs Node 24, a Telegram bot token, your Telegram user id and an OpenRouter key.
Supabase is optional locally; without it jobs are kept in memory.

```bash
pnpm install
cp .env.example .env              # fill in the values
cp -R profile.example profile     # write your own facts, then remove the [VERIFY] tags
pnpm dev
```

Deploying: [docs/DEPLOY.md](docs/DEPLOY.md). Design choices: [docs/DECISIONS.md](docs/DECISIONS.md).

## Checks

```bash
pnpm test                  # unit and bot tests, no network
pnpm lint                  # eslint and typecheck
pnpm eval:extract          # extraction accuracy on the fixtures (calls the model)
pnpm eval:truth            # does the review catch planted false claims (calls the model)
pnpm try:draft -- upwork-code linkedin-dm
pnpm db:check              # every database call against your project
```

## Limits

- The truth review is a model judging a model. Read each draft before sending it.
- Gmail drafts are not built.
- One owner only.
