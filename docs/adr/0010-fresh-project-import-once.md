# ADR 0010: The owner's bot history is imported once into the fresh project

Status: accepted (2026-12-10)

## Context

Decision I: the existing bot keeps its jobs, drafts and status history in the first Supabase project, with a single-owner schema. The SaaS schema is multi-tenant and lives in a fresh project (ADR 0006). The bot must keep working throughout.

## Decision

Start the SaaS in the fresh project and copy the owner's history once, rather than migrating the old database in place.

- The bot switches storage by itself when the owner's Telegram chat is linked to an account (`LinkedRepository`), so no flag can be forgotten and unlinking switches back.
- `import:history` copies jobs, drafts, status changes, a pending reminder and message links with their original dates. It refuses to write if any job would not read back unchanged, and tags each job with `imported_from` so a rerun only adds new ones. It runs after linking, so nothing new lands in the old database afterwards.
- The old project and service stay read-only as a rollback for a while, then are removed.

## Consequences

The new schema carries no single-owner leftovers. The cost is one adapter (`V1Repository`) that maps the bot's records onto jobs, applications, drafts and follow-ups, and that the bot's statuses map onto stages (offer is won; rejected and no reply are lost with that reason). Done on 2026-12-10: 10 jobs and 17 drafts copied and checked.
