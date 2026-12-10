# ADR 0003: pg-boss for background jobs

Status: accepted (2026-12-10)

## Context

Reminders, PDF rendering, emails and long AI jobs need retries, schedules and idempotency, and must survive restarts. The follow-up timer today lives in memory.

## Decision

pg-boss on the existing Postgres. Jobs can be created in the same transaction as the data they act on, and no new vendor is added.

## Consequences

A long-running worker process is needed (during the free hosting phase it shares the one Render service). Inngest was the alternative; it adds a service and its dashboard is nicer.
