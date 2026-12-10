# ADR 0007: Email, monitoring and analytics on free tiers; no Redis yet

Status: accepted (2026-12-10)

## Context

The brief lists Resend, Sentry, PostHog and Upstash.

## Decision

Resend, Sentry and PostHog on free tiers. Rate limits are stored in Postgres until traffic needs Redis; Upstash is added then behind the same interface.

## Consequences

Postgres rate limiting costs a write per counted request, acceptable at current volume.
