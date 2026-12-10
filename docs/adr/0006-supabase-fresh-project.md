# ADR 0006: A fresh Supabase project for the SaaS

Status: accepted (2026-12-10)

## Context

The multi-tenant schema touches every table. The current project holds the owner's single-tenant history.

## Decision

Create a new Supabase project (free plan) for the SaaS schema; import the owner's history once at cut-over. Staging runs locally in Docker. It stays separate from LeadDesk.

## Consequences

No automatic backups on the free plan, so a manual weekly `pg_dump` kept off GitHub. Pro plan at the hosting upgrade trigger.
