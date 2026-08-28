# RawNode Release, Benchmark, and Production-Validation Approval v1

## Identity

```text
rawnode-release-evidence-approval@1.0.0
```

## Purpose

Govern whether a specific RawNode source revision and evidence set may be represented as an approved release.

## Primary path

```text
SOURCE_CANDIDATE
→ SCOPE_REVIEW
→ COMPATIBILITY_REVIEW
→ SECURITY_REVIEW
→ CORRECTNESS_REVIEW
→ BENCHMARK_METHODOLOGY_REVIEW
→ BENCHMARK_RESULT_REVIEW
→ PRODUCTION_VALIDATION_REVIEW
→ ROLLBACK_REVIEW
→ APPROVAL_PENDING
→ RELEASE_APPROVED
→ RELEASED
→ OBSERVATION
→ STABLE | IMPROVEMENT_REQUIRED
```

## Alternate outcomes

```text
REVISION_REQUIRED
DEFERRED
REJECTED
DEPRECATED
SUPERSEDED
```

## Evidence boundary

A release projection requires a frozen source revision, reconciled scope, compatibility and migration contract, security and correctness evidence, reviewed benchmark methodology and results, approved production validation, rollback, limitations, eight review records, one release approval, and an authorized release transition.

## Public visibility

Internal review comments, tasks, actor permissions, governance-exception reasons, and restricted evidence do not enter the public release projection.
