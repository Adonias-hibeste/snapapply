# Security

Applyvue holds people's job applications, CVs, work history, client deals and signatures. This
file says how to report a problem and checks the app against OWASP ASVS 4.0.3 Level 2 (milestone
7, D84). Each line is marked **Met**, **Partly** (with what is missing) or **N/A**.

## Reporting a vulnerability

Please use GitHub's private reporting: the **Security** tab of this repository, then
**Report a vulnerability**. Do not open a public issue. You will get a reply within 7 days.
Testing must stay within your own account: no access to other people's data, no denial of
service, no social engineering.

## ASVS Level 2 checklist

### V1 Architecture and threat model

- **Met.** Trust boundaries written down in `docs/ARCHITECTURE.md`: browser, web server (user's
  session, row-level security), server-only code with the secret key (allowed in named files
  only, enforced by a lint rule), worker and bot (secret key, every query scoped to a workspace).
- **Met.** Decisions with security impact are recorded (`docs/DECISIONS.md`, `docs/adr/`).
- **Partly.** No formal threat model document; the decisions cover each feature's abuse cases.

### V2 Authentication

- **Met.** No passwords: email link or Google through Supabase Auth with PKCE.
- **Met.** Optional TOTP second factor. Once on, the database itself hides the user's data from a
  session that has not passed it (`app.session_meets_mfa()`), not only the web app.
- **Met.** Sign-in links are limited per address (5 per 15 minutes) and per sender IP (20 per 15
  minutes), before Supabase's own project-wide limits.
- **Met.** One-time codes (deal signing, account deletion) are 6 digits, stored as an HMAC keyed
  with the server secret, valid 10 minutes, at most 5 wrong tries, at most 5 sent an hour.
- **Met.** Sensitive actions need fresh proof: account deletion needs the typed email and a new
  TOTP or emailed code.
- **N/A.** Password rules, password reset and credential storage: there are no passwords.

### V3 Session management

- **Met.** Sessions are `httpOnly`, `SameSite=Lax`, `Secure` (production) cookies handled on the
  server; tokens never reach page scripts.
- **Met.** Users see their sessions (browser, address, last active) and can end one or all others.
- **Met.** Sign-out ends the session; account deletion removes every session.
- **Partly.** Session lifetime follows Supabase's defaults; an idle timeout is set in the hosted
  project's Auth settings at deploy (step 6).

### V4 Access control

- **Met.** Every product table has row-level security and every row carries its `workspace_id`;
  child rows use composite foreign keys so a row cannot point at another workspace's data.
- **Met.** Table privileges match the policies; anonymous visitors have none on any table.
- **Met.** pgTAP tests check every table for cross-workspace reads and writes and anonymous access,
  in CI on every push. A test fails if a new table is not listed.
- **Met.** Public pages (proof `/p/…`, deal `/d/…`) use 32-byte random tokens stored only as
  SHA-256; every client action checks the token and the newest version in the database.
- **Met.** Files are in private buckets, readable only by the workspace, and served through
  signed links that last a minute (exports, signed copies) or a few minutes (images).

### V5 Validation, sanitisation and encoding

- **Met.** Every server action and route checks its input (Zod or explicit patterns, length caps).
- **Met.** React escapes output; email HTML is escaped (`escapeHtml`); deal documents are rendered
  by one server-side renderer from structured data, never from browser HTML.
- **Met.** Queries are parameterised. The one place that builds SQL from names (the data export)
  takes them from the catalogue and quotes them.
- **Met.** Imported websites are fetched only from public addresses (http(s), standard ports,
  every resolved address checked at connect time and after each redirect, size and time limits).
- **Met.** Model output is treated as data: suggestions are checked against their source in code,
  deal AI answers are typed operations reviewed by the user, and nothing reaches a draft or a
  deal until the user accepts it.

### V6 Cryptography

- **Met.** Only platform crypto (Node `crypto`, Postgres `pgcrypto`): SHA-256 for tokens, HMAC
  keyed with `SHARE_LINK_SECRET` for codes, visitor ids and rate-limit subjects, Paddle webhooks
  verified with HMAC and a 60-second window.
- **Met.** Signed deal versions are frozen with a SHA-256 of their HTML; signed PDFs are hashed in
  Postgres.
- **Met.** Random values come from `crypto.randomBytes` / `randomInt` / `gen_random_uuid()`.

### V7 Errors and logging

- **Met.** Logs carry ids and counts, never message bodies, drafts, CVs or contact details (pino).
- **Met.** Users see plain messages; database and provider details are not shown.
- **Met.** An audit log records sign-in related changes, plan changes, exports
  and signatures, with time, address and browser.
- **Partly.** No alerting on unusual activity yet; added with hosting (step 6).

### V8 Data protection

- **Met.** Pages with client data send `Cache-Control: private, no-store`, `noindex` and no
  referrer.
- **Met.** Users can export everything (D80) and delete their account with all rows, files and the
  sign-in (D81). The privacy page lists every service that receives data (D82).
- **Met.** Payment instructions on a deal are never sent to AI; AI requests only go to hosts that
  keep no data.
- **Partly.** Database backups follow the Supabase plan in use (daily on free, no point-in-time).

### V9 Communications

- **Met.** HTTPS only in production: HSTS (two years, preload), `upgrade-insecure-requests`.
- **Met.** Every outside service is called over TLS.

### V10 Malicious code

- **Met.** Dependencies are pinned by the lockfile, `pnpm audit --prod` runs in CI, Renovate
  proposes updates, GitHub Actions are pinned to commit hashes with read-only permissions.
- **Met.** gitleaks scans the full history in CI; GitHub secret scanning with push protection.

### V11 Business logic

- **Met.** Plan limits are counted and enforced in the database (SQLSTATE `AV429`), not the page.
- **Met.** Rate limits (D84), counted in Postgres so all servers share them: AI requests 30 a
  minute per user, imports and re-scores 20 an hour, job captures 60 an hour, client emails 30 an
  hour, deal page actions 60 a minute per address, view pings 240 a minute per address.
- **Met.** Deal flows are ordered by the database: only the newest version can be accepted or
  signed, a signed version cannot change, stages never leave Lost.
- **Met.** A subscription is cancelled before an account is deleted, or nothing is deleted.
- **Met.** The public demo (D88) is one shared account marked by the server. In it, AI always
  uses the free stand-in, the worker drops every email, uploads, website imports, billing, export,
  account deletion, Telegram linking and authenticator setup are refused, its email and phone
  cannot change (database trigger), an authenticator app cannot lock it, and client signing codes
  are shown on the page instead of emailed. Its proof and deal pages say they are a demo. It is
  rebuilt every hour, and opening it is rate limited per address.

### V12 Files and resources

- **Met.** Uploads are checked by their bytes (not the name or type the browser reports), capped in
  size, stripped of metadata (images), and stored per workspace in private buckets.
- **Met.** Downloads use `Content-Disposition` with fixed names; no user-chosen paths.

### V13 API and web services

- **Met.** Server actions have Next.js's Origin check; POST route handlers that use the session
  check the Origin too (`lib/security/origin.ts`). The Paddle webhook is verified by signature.
- **Met.** View pings accept only small JSON from the same site and always answer 204.

### V14 Configuration

- **Met.** Content Security Policy with a per-request nonce for scripts (`'strict-dynamic'`),
  `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`.
- **Met.** `X-Frame-Options: DENY`, `nosniff`, strict referrer, `Permissions-Policy`.
- **Met.** Secrets only in environment variables; `.env.example` lists names without values.
- **Partly.** Styles allow `'unsafe-inline'` (needed by Next.js in development and some
  components); scripts are locked down.

## Known gaps

- No CAPTCHA on sign-in; per-address and per-email limits are used instead.
- Session idle timeout and alerting are set up with hosting (milestone 7, step 6).
- No outside penetration test yet.
- Demo visitors share one account, so one visitor can see or undo another's changes until the
  next hourly reset. Nothing in it is real, and links shared from it say so.
- The old single-owner bot service and its database are still running as a rollback after the
  cut-over; they are retired after a short period of use.
