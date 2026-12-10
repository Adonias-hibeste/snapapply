# ADR 0005: Free hosting until two paying clients

Status: accepted (2026-12-10)

## Context

The owner wants no hosting bill until there are at least two paying clients.

## Decision

One free Render web service runs the bot, worker and API as one process, kept awake by UptimeRobot. The web app runs on Vercel Hobby until live billing is switched on. Details and upgrade triggers: ARCHITECTURE.md, free hosting phase.

## Consequences

Free limits: 512 MB memory, one always-on service, non-commercial use on Vercel Hobby. Splitting the units later is a deploy change only.
