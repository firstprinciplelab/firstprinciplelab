# First Principle Lab Publication Approval Workflow `1.0.0`

## Purpose

Govern the movement of a technical-publication revision from draft through
review, approval, and publication without allowing a direct status edit to
impersonate institutional authority.

## Subject

The first instance is bound to:

```text
Publication: FPL-TR-2026-001
Title: RawNode SDSPA Protocol v3 Representation Alignment
Revision: exact current Knowledge Core revision
```

## Primary lifecycle

```text
DRAFT
→ SUBMITTED
→ INITIAL_REVIEW
→ TECHNICAL_REVIEW
→ EVIDENCE_REVIEW
→ CONFIDENTIALITY_REVIEW
→ EDITORIAL_REVIEW
→ APPROVAL_PENDING
→ APPROVED
→ PUBLISHED
```

Alternate states:

```text
AUTHOR_REVISION
DRAFT_REVISION
DEFERRED
REJECTED
SUPERSEDED
ARCHIVED
```

## Primary transitions

| Transition | From | To | Required role | Permission |
|---|---|---|---|---|
| `submit` | DRAFT / AUTHOR_REVISION | SUBMITTED | publication.author | publication.submit |
| `accept_for_review` | SUBMITTED | INITIAL_REVIEW | publication.initial_reviewer | publication.review.initial |
| `approve_initial` | INITIAL_REVIEW | TECHNICAL_REVIEW | publication.initial_reviewer | publication.review.initial |
| `approve_technical` | TECHNICAL_REVIEW | EVIDENCE_REVIEW | publication.technical_reviewer | publication.review.technical |
| `approve_evidence` | EVIDENCE_REVIEW | CONFIDENTIALITY_REVIEW | publication.evidence_reviewer | publication.review.evidence |
| `approve_confidentiality` | CONFIDENTIALITY_REVIEW | EDITORIAL_REVIEW | publication.confidentiality_reviewer | publication.review.confidentiality |
| `approve_editorial` | EDITORIAL_REVIEW | APPROVAL_PENDING | publication.editor | publication.review.editorial |
| `approve_publication` | APPROVAL_PENDING | APPROVED | publication.approver | publication.approve |
| `publish` | APPROVED | PUBLISHED | publication.publisher | publication.publish |

## Review records

Five transitions append authoritative review records:

```text
initial
technical
evidence
confidentiality
editorial
```

A review comment is not itself an approval. Approval is created only by the
corresponding authorized transition.

## Decisions and approvals

`approve_confidentiality` appends a `public-disclosure` decision.

`approve_publication` appends a `publication` approval bound to the exact
subject revision.

`publish` requires both records plus all five reviews.

## Tasks

Transitions may create the next role-specific task. Existing open tasks are
completed in the same transaction that commits the transition.

## Visibility projection

Internal workflow states map to restrained public statuses. Internal reasons,
comments, actor roles, task details, and restricted evidence are never exposed
merely because an instance exists.

## Concurrency

The client submits `expectedVersion`. A stale version receives a conflict and
must reload the current record.

## Idempotency

The client submits a unique idempotency key. Repeating the same committed
request returns the prior result and does not append another transition.

## CSRF

The form token binds:

```text
actor
workflow instance
instance version
issue time
HMAC signature
```

A token from an earlier instance version cannot authorize the next mutation.

## Separation of duty

Production requires:

```text
author != publication approver
author != publisher
```

The non-production owner fallback may override this only when the explicit
development override is enabled.

## Audit

Every transition appends a hash-linked audit record containing actor, role,
prior state, next state, versions, subject revision, request identity,
correlation identity, reason, and timestamp.

## Public publication proof

The public projection compiler requires:

```text
PUBLISHED state
+
valid publish transition
+
all five approved reviews
+
public-disclosure decision
+
publication approval
+
exact subject revision and fingerprint
+
exact workflow definition fingerprint
```
