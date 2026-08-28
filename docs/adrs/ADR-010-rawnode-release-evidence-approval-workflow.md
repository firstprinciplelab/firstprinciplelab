# ADR-010 — RawNode Release, Benchmark, and Production-Validation Approval Workflow

## Status

Accepted for implementation in First Principle Lab application version 0.9.0. Production activation remains subject to the institutional commissioning gate.

## Context

The RawNode public record graph already distinguishes package version metadata, benchmark methodology, benchmark results, development integration, production validation, capability gaps, governance decisions, and release authority. A package version alone is not a release decision.

## Decision

First Principle Lab will govern RawNode release authority through an explicit application-level workflow using the shared institutional workflow engine.

The workflow separately reviews:

1. included and excluded scope;
2. compatibility and migration;
3. security evidence;
4. correctness and regression evidence;
5. benchmark methodology;
6. benchmark raw outputs and conclusions;
7. production-validation evidence;
8. rollback;
9. final approval;
10. release issuance and observation.

## Invariants

- The current `1.0.0` record remains a source candidate until the evidence contract is satisfied.
- Benchmark methodology is not a benchmark result.
- Local development integration is not universal production validation.
- Release approval is revision- and source-specific.
- Direct database state edits cannot compile a valid public release projection.
- The primary maintainer cannot silently approve or issue their own release.
- Known limitations remain part of the released projection.
- RawNode is allowed to be deferred, rejected, improved, deprecated, or superseded.

## Consequences

The public RawNode release record can eventually be generated from governed workflow proof rather than manually promoted status fields. The same shared workflow engine now governs Publications, Research, and Technology release authority without becoming a generic BPM platform.
