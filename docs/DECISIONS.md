# Decisions

Format: date · decision · reason · status (open / accepted / rejected).

## 2026-11-27

- **D1 Profile storage:** keep real profile files out of git and sync them to Supabase with `pnpm profile:sync`; commit templates under `profile.example/`. Reason: writing samples and rates are private, and the deployed bot reads the profile from the database. · accepted
- **D2 Hosting:** Render Starter (always on). Reason: the free tier sleeps after 15 minutes idle (30–60 s cold start) and in-process cron would not fire while asleep. · accepted
- **D3 Plan and draft in one structured call.** Reason: same reasoning order with one fewer round trip (about 3–6 s faster); the plan is still stored. · accepted
- **D4 Node 24 LTS.** Reason: Node 20 reached end of life in April 2026. · accepted
- **D5 Gmail scope `gmail.compose`**, with sending blocked in code and by a test. Reason: Gmail has no drafts-only scope. · accepted
- **D6 Server-side refusal fallback on Sonnet calls.** Reason: a false-positive refusal retries on another model instead of failing the job. · accepted
