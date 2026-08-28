# ADR-008 — Institutional Runtime Commissioning and Acceptance

**Status:** Accepted implementation direction  
**Release:** First Principle Lab v0.7.1  
**Date:** 2026-08-27

## Context

The public platform, knowledge records, publication workflow, reviewer workspace,
identity model, organization boundary, session registry, RawMongo repositories,
access bridge, audit chain, outbox, public projection, backup service, and restore
service exist as implemented application capabilities.

Those capabilities are not institutionally authoritative merely because their
source files exist. The real application must prove that its actual RawNode
services, database, sessions, authorization decisions, workflow transactions,
public projections, and recovery procedures operate together.

## Decision

First Principle Lab adopts an explicit commissioning gate.

A release is not considered an accepted institutional runtime until a
fingerprinted commissioning report proves all required checks for the target
environment.

Commissioning is:

- fail closed for required checks;
- evidence-producing;
- repeatable;
- non-destructive by default;
- environment-specific;
- independent of the public request hot path;
- based entirely on RawNode and primitive Node.js capabilities.

## Required evidence

The commissioning report must cover:

1. production-safe configuration;
2. RawNode service bindings;
3. RawMongo migrations;
4. owner and organization authority;
5. durable publication workflow;
6. workflow-derived public projection;
7. live HTTP authentication and workspace authorization when requested;
8. restart durability;
9. isolated backup and restore when required.

## Consequences

- v0.8.0 must not begin until v0.7.1 is accepted in the real application.
- memory drivers remain test-only;
- a source-level verifier cannot substitute for restart and restore proof;
- no secret, password, session token, or private review content may enter a report;
- reports are integrity-fingerprinted and retained under `storage/commissioning`.
