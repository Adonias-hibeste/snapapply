# SnapApply

**An AI agent that turns a job-post screenshot into a checked, ready-to-send application.**

[![CI](https://github.com/Adonias-hibeste/snapapply/actions/workflows/ci.yml/badge.svg)](https://github.com/Adonias-hibeste/snapapply/actions/workflows/ci.yml)

Vision extraction, drafting in the owner's voice, guardrails against invented claims, and
an evaluation suite. Private by design: it drafts, a person sends.

[Case study](docs/CASE_STUDY.md) · [Evaluation results](docs/EVALS.md) ·
[Design decisions](docs/DECISIONS.md) · [Deploy guide](docs/DEPLOY.md)

## Highlights

|                                  |                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vision and structured output** | Screenshots become schema-validated fields. Emails and codes are copied exactly; unclear ones are confirmed with the user.                                                               |
| **Guardrails**                   | Claims must cite profile facts. Codes, answers, length, links, amounts and numbers are checked in code, then a model reviews for unsupported claims. Failures are rewritten up to twice. |
| **Personal voice**               | Owner style rules, banned phrases, varied openings, and learning from the versions actually sent.                                                                                        |
| **Evaluations**                  | Fictional fixtures and three scripts for extraction, truthfulness and end-to-end quality.                                                                                                |
| **Operations**                   | Per-job model cost logging, redacted logs, owner-only access, webhook secret check, daily follow-up reminders.                                                                           |

## Measured

On 16 fictional posts; method and limits in [docs/EVALS.md](docs/EVALS.md).

| Extracted fields correct | Required items present | Drafts with no unsupported claim left | Model cost per drafted job |
| ------------------------ | ---------------------- | ------------------------------------- | -------------------------- |
| 114/116                  | 12/12                  | 10/12                                 | about $0.01                |

## How it works

```mermaid
flowchart LR
    A[Screenshot or text] --> B[Extract<br/>vision + schema]
    B --> C{Missing or<br/>unclear?}
    C -- yes --> D[Ask the owner] --> E
    C -- no --> E[Draft<br/>profile facts + style]
    E --> F[Checks in code]
    F --> G[Truth review]
    G -- fails, max 2 --> E
    G --> H[Draft, checklist,<br/>private gaps]
    H --> I[(Log)] --> J[Follow-up reminder]
```

## Example

A fictional post asks for a Flutter developer who has shipped to both app stores. The
draft:

> Hi Hanna. You want a flutter developer who has shipped to both app stores.
>
> At Doulado i moved a clinical practice web app to mobile with Flutter. Before that i
> worked on Sefere, a social app for the Habesha community, released on the iOS App Store.

And privately, to the owner only:

> The facts do not show an Android release, so i did not claim one.

Style is set by the owner: correct punctuation, friendly and professional, no em dashes.

## Features

- LinkedIn notes and messages, email, Upwork proposals, recruiter chats, application
  forms, follow-ups and replies.
- Buttons for shorter, warmer, more formal, more confident, other channels and
  regenerate, plus refinement by chat.
- `/log`, `/stats`, `/followups`, `/settings`, `/profile`, `/style`, `/addsample`,
  `/final`, `/reply`.

## Stack

TypeScript (strict) · Node 24 · grammY · OpenRouter (zero-data-retention hosts only) ·
Zod · Supabase · pino · Vitest · GitHub Actions · Render

| Folder         | Contents                                               |
| -------------- | ------------------------------------------------------ |
| `src/pipeline` | extraction, drafting, truth review, checklist          |
| `src/checks`   | rules enforced in code                                 |
| `src/bot`      | Telegram handlers, buttons, tracking                   |
| `src/profile`  | profile parsing and sync                               |
| `src/db`       | storage interface, Supabase and in-memory versions     |
| `evals`        | fictional posts, fictional profile, evaluation scripts |

## Run it

Needs Node 24, a Telegram bot token, your Telegram user id and an OpenRouter key.
Supabase is optional locally; without it jobs are kept in memory.

```bash
pnpm install
cp .env.example .env              # fill in the values
cp -R profile.example profile     # write your own facts, then remove the [VERIFY] tags
pnpm dev
```

```bash
pnpm test           # unit and bot tests, no network
pnpm lint           # eslint and typecheck
pnpm eval           # end to end on all fixtures (calls the model)
pnpm eval:extract   # reading accuracy, text and screenshots (calls the model)
pnpm eval:truth     # does the review catch planted false claims (calls the model)
pnpm db:check       # every database call against your project
```

## Limits

- The truth review is a model judging a model. Read each draft before sending it.
- A draft that needs rewrites can take 30 seconds or more.
- One owner only. Gmail drafts are not built.

## Author

Adonias Hibeste, full-stack AI developer in Addis Ababa.
[Portfolio](https://adonias-hibeste.vercel.app) ·
[GitHub](https://github.com/Adonias-hibeste) ·
[LinkedIn](https://www.linkedin.com/in/adonias-hibeste/)
