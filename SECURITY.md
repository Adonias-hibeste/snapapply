# Security

Applyvue holds people's job applications, CVs and work history. This file says how to report a
problem and what protects that data today. First version (milestone 1); the full checklist
(OWASP ASVS Level 2) is completed in milestone 7.

## Reporting a vulnerability

Please use GitHub's private reporting: the **Security** tab of this repository, then
**Report a vulnerability**. Do not open a public issue. You will get a reply within 7 days.
Testing must stay within your own account: no access to other people's data, no denial of
service, no social engineering.

## What protects the data today

**Accounts**

- Sign-in by email link or Google through Supabase Auth with PKCE; no passwords stored by us.
- Optional two-factor (TOTP). Once a user has it, the database itself hides their data from a
  session that has not passed it (`app.session_meets_mfa()`), not only the web app.
- Sessions are `httpOnly` cookies handled on the server. Users can see and revoke sessions.
- Telegram linking uses a one-time 16-byte token, valid 10 minutes, stored only as SHA-256.

**Data isolation**

- Every product table has row-level security, and every row carries its `workspace_id`. Child
  rows use composite foreign keys, so a row cannot point at another workspace's data.
- Table privileges match the policies; anonymous visitors have none on any table.
- pgTAP tests (`packages/db/v1/supabase/tests`) check every table for cross-workspace reads and
  writes and anonymous access. They run in CI on every push.
- Server code that uses the secret key (the bot and the worker) scopes every query to one
  workspace in code.

**Content from outside**

- Imported websites are fetched by the worker only from public addresses: http(s), standard
  ports, every resolved address checked at connect time and after each redirect, size and time
  limits. Uploaded CVs must be real PDFs (checked by their first bytes), at most 5 MB, in a
  private storage bucket per workspace.
- Text the model reads is treated as data. Suggestions from imports are checked against the
  source in code before the user sees them, and nothing reaches a draft until the user accepts
  it.
- The app never sends on the user's behalf on other platforms (ADR 0009).

**Code and secrets**

- Secrets live only in environment variables; `.env` and personal profile files are never
  committed. GitHub secret scanning with push protection is on, and CI runs gitleaks over the
  full history.
- CI: lint, types, tests, database policy tests, builds, and `pnpm audit` on production
  dependencies. Actions are pinned to commit hashes with read-only permissions; Renovate
  proposes dependency updates.
- Logs carry ids and counts, never message bodies, drafts, CVs or contact details.

**Web**

- Headers: `X-Frame-Options: DENY`, `nosniff`, strict referrer, `Permissions-Policy`, HSTS.

## Known gaps

- No content security policy yet (milestone 2, once the editor's needs are known).
- No rate limits on sign-in or imports beyond Supabase's own (milestone 7).
- The old single-owner bot service and its database are still running as a rollback after the
  cut-over; they are retired after a short period of use.
