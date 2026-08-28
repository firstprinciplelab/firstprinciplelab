# ADR-009 — Research Finding Verification Workflow

## Status

Accepted for implementation in First Principle Lab v0.8.0. Production activation remains gated by a passing v0.7.1 institutional commissioning report.

## Context

First Principle Lab already has a reusable publication workflow and one real Research-to-Publication lineage. Research now requires its own explicit state machine so that questions, evidence, findings, negative outcomes, confidentiality, technology inputs, and publication inputs are governed rather than inferred from mutable status fields.

## Decision

Implement `research-finding-verification@1.0.0` as an application-level workflow that reuses the shared `app/Workflow` engine, repository contract, transaction boundary, optimistic concurrency, idempotency, audit chain, task model, outbox, and CSRF system.

Use a domain-specific runtime, policy, requirement evaluator, subject provider, and projection compiler. Do not create a second workflow engine and do not extract a RawNode framework primitive yet.

Support VERIFIED, INCONCLUSIVE, and REFUTED as equal terminal research outcomes before routing to Technology, Publication, or Archive.

## Consequences

- Research authority becomes explicit and revision-bound.
- Negative and inconclusive findings remain preserved.
- Public finding projections require four approved reviews and an explicit outcome/disclosure decision.
- The existing SDSPA finding becomes the first real workflow subject.
- A production rollout requires v0.7.1 commissioning PASS evidence.
