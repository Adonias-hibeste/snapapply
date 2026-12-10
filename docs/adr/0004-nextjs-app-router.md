# ADR 0004: Next.js App Router for the web app

Status: accepted (2026-12-10)

## Context

Public proof and deal pages need server rendering, `noindex` headers and fast mobile loads. Interactive AI edits need streaming route handlers. Today's web app is a Vite SPA with a Hono API.

## Decision

`apps/web` on Next.js App Router. Today's screens and components move over. Server actions are thin wrappers; a versioned `/api/v1` serves the bot, worker and the future Flutter app.

## Consequences

A larger framework to learn and keep current. Components move to `packages/ui` with little change.
