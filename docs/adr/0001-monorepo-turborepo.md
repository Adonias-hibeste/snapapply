# ADR 0001: Monorepo with pnpm workspaces and Turborepo

Status: accepted (2026-12-10)

## Context

The product grows from one bot into a web app, a bot, a worker and shared packages (core, ai, editor, documents, db, integrations, ui). One repository keeps types shared and changes atomic.

## Decision

pnpm workspaces for linking, Turborepo for cached builds and task order. Apps live in `apps/`, libraries in `packages/`. Today's code moves first into `apps/bot` without behaviour change, then splits into packages.

## Consequences

One lockfile and one CI. Turborepo adds a config file and a cache folder. Import boundaries are enforced by lint rules, see ARCHITECTURE.md.
