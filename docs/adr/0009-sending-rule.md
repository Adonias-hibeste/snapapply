# ADR 0009: User-initiated email sending allowed

Status: accepted (2026-12-10)

## Context

The old rule said draft only, never send, including email. Deal packs, signing and reminders need email.

## Decision

Never send on the user's behalf on Upwork, LinkedIn, Telegram, WhatsApp or Gmail (Gmail stays `drafts.create` only). App email through Resend goes out only after the user clicks Send, or is transactional mail the user set up: their own reminders, signing codes, signed copies.

## Consequences

Every send is logged. Client-facing email is always previewed first.
