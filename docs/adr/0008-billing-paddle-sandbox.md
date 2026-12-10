# ADR 0008: Paddle in sandbox for billing

Status: accepted (2026-12-10)

## Context

Plans need checkout, webhooks and usage limits. Payouts go to Payoneer.

## Decision

Paddle as merchant of record, built against the sandbox. The live account is applied for later; plan limits work without it.

## Consequences

Paddle takes a percentage per sale. Live billing is one of the hosting upgrade triggers.
