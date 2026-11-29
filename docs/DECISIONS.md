# Decisions

Format: date · decision · reason · status (open / accepted / rejected).

## 2026-11-27

- **D1 Profile storage:** keep real profile files out of git and sync them to Supabase with `pnpm profile:sync`; commit templates under `profile.example/`. Reason: writing samples and rates are private, and the deployed bot reads the profile from the database. · accepted
- **D2 Hosting:** Render Starter (always on). Reason: the free tier sleeps after 15 minutes idle (30–60 s cold start) and in-process cron would not fire while asleep. · accepted
- **D3 Plan and draft in one structured call.** Reason: same reasoning order with one fewer round trip (about 3–6 s faster); the plan is still stored. · accepted
- **D4 Node 24 LTS.** Reason: Node 20 reached end of life in April 2026. · accepted
- **D5 Gmail scope `gmail.compose`**, with sending blocked in code and by a test. Reason: Gmail has no drafts-only scope. · accepted
- **D6 Server-side refusal fallback on Sonnet calls.** Reason: a false-positive refusal retries on another model instead of failing the job. · rejected (superseded by D7)

## 2026-11-29

- **D7 OpenRouter instead of a direct model API**, behind the same provider interface. Requests are limited to zero-data-retention hosts that do not train on prompts. Reason: one key, many low-cost models, per-call cost reporting. · accepted
- **D8 `deepseek/deepseek-v4.1-flash` for extraction** (`MODEL_EXTRACT` overrides it). On 16 text and 16 rendered-screenshot posts: 99.6% of fields correct, one critical error, median 4.7 s, p90 15.6 s, about $0.0012 per job. `openai/gpt-6-luna` scored the same at about a quarter of the cost and a lower p90 (6.2 s). · accepted
- **D9 Confirm lookalike characters.** Emails and codes read from screenshots that mix 0/O or 1/l/I are confirmed with the owner whatever confidence the model reports. Reason: every model compared misread them. · accepted
- **D10 Profile read from local files for now.** `/addsample` and `/style rebuild` write to `profile/style.md`; syncing to the database waits until Supabase is connected. Reason: no database yet, and the files are the source of truth either way. · accepted
- **D11 Owner style rules** live under "My rules" in `profile/style.md` and override the learned guide. Reason: a style can be set before any writing samples exist. · accepted
- **D12 Style edits that cannot change meaning are applied in code** (sentence capitals, lower-case "i" inside a sentence) instead of spending a model round. Contractions are not auto-expanded; they fail the check and the draft is rewritten. · accepted
- **D13 The same model reviews each draft** for unsupported claims, missed instructions and real language errors, on top of the code checks. Reason: one key and low cost; `MODEL_CHECK` can point elsewhere. · accepted
- **D14 Copy button only up to 256 characters** (Telegram limit); longer drafts are tap-to-copy blocks. · accepted
