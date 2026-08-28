# Research Finding Verification Workflow v1

## Definition

```text
research-finding-verification@1.0.0
```

## Lifecycle

```text
PROPOSED
→ TRIAGE
→ ACCEPTED | REJECTED | DEFERRED
→ PLANNED
→ ACTIVE
→ EVIDENCE_COLLECTION
→ ANALYSIS
→ FINDING_PROPOSED
→ METHODOLOGY_REVIEW
→ EVIDENCE_REVIEW
→ TECHNICAL_REVIEW
→ CONFIDENTIALITY_REVIEW
→ VERIFIED | INCONCLUSIVE | REFUTED
→ TECHNOLOGY_INPUT | PUBLICATION_INPUT | ARCHIVED
→ SUPERSEDED
```

## Invariants

1. Every instance is bound to an immutable definition fingerprint.
2. Every instance is bound to an exact finding revision and fingerprint.
3. Evidence, methodology, analysis, finding, and limitations requirements are machine enforced.
4. Methodology, evidence, technical, and confidentiality reviews are separate records.
5. VERIFIED is never the only acceptable outcome.
6. Public projection requires an approved disclosure/outcome decision.
7. Direct database state changes cannot compile a valid projection.
8. High-risk same-actor decisions require a governed exception or a development-only override.
9. Realtime is optional; correctness uses normal HTTP and durable transactions.
