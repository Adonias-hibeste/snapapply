# ADR 0002: Anthropic as the default AI provider, OpenRouter as fallback

Status: accepted (2026-12-10)

## Context

The brief asks for Anthropic first and sub-second first tokens on quick edits. Today everything runs through OpenRouter with DeepSeek models (D7, D8) behind `AiProvider`.

## Decision

Add an Anthropic provider with streaming and prompt caching and make it the default: a fast tier (Claude Haiku 5.5) for selection edits and a strong tier (Claude Sonnet 5.5) for drafting and cross-document edits. Model names come from config. OpenRouter stays as a provider for fallback and for cheap eval runs.

## Consequences

Pay per use, so a monthly cap is set in the provider console. Latency is measured per task in `ai_runs`; the default is revisited if the numbers say so.
