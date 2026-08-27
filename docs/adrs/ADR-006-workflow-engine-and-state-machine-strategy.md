# ADR-006 — Workflow Engine and State-Machine Strategy

| Field | Value |
|---|---|
| Status | Accepted for the First Principle Lab application boundary |
| Date | 2026-08-27 |
| Decision owner | Ericson Weah |
| Initial workflow | Publication Approval `1.0.0` |
| Initial subject | `FPL-TR-2026-001` |
| Framework extraction | Deferred |

## Context

First Principle Lab now preserves public research, evidence, findings, RawNode
technology records, production-validation records, governance decisions,
publication candidates, artifacts, and revisions. Those records require an
operational authority model that answers:

- who submitted a revision;
- which reviews were required;
- which revision was reviewed;
- who approved public disclosure;
- who approved publication;
- who executed publication;
- what state existed before and after each action;
- whether a later retry duplicated the action;
- whether a direct data edit could impersonate approval.

A mutable `status` field is not sufficient.

The institutional workflow specification requires shared workflow primitives
combined with explicit domain state machines. The technical architecture
prefers a modular monolith and in-process domain events before distributed
workflow infrastructure.

## Decision

Implement workflow as an application-level bounded context under
`app/Workflow`.

The first implementation is a versioned Publication Approval state machine.
It is not a generic BPM designer and it is not coupled to RawNode
Microservice.

### Core authority

A valid publication projection requires:

1. an immutable workflow definition and fingerprint;
2. an instance bound to the exact publication revision and fingerprint;
3. committed, ordered transitions;
4. approved initial, technical, evidence, confidentiality, and editorial
   reviews;
5. an approved public-disclosure decision;
6. a revision-matched publication approval;
7. an authorized publish transition;
8. a continuous audit chain.

Changing only `workflow_instances.state` must not authorize publication.

### Persistence

Development may use the deterministic memory repository.

Production must use the RawMongo repository with transactions enabled. Every
transition atomically updates the instance projection and appends transitions,
tasks, reviews, decisions, approvals, audit, outbox events, idempotency
results, and any public projection.

### Concurrency and retries

Every transition command contains:

- `expectedVersion`;
- an idempotency key;
- a request ID;
- a correlation ID.

Optimistic concurrency rejects stale actions. An idempotent retry returns the
first committed result.

### Authorization

Transition authorization is server-side and default-deny. It evaluates:

- authenticated actor;
- role;
- permission;
- organization scope;
- current state;
- transition;
- exact subject revision;
- requirements;
- separation of duty.

In production, the author cannot approve or publish their own publication.

### Confidentiality

Confidentiality review is an explicit state rather than a hidden checkbox.
Public disclosure is recorded as a governed decision linked to the exact
subject revision.

### Events

Transitions write a transactional outbox. In-process events may be dispatched
after commit for immediate integrations, but delivery failure cannot roll back
an already committed transition. Durable consumers later claim outbox records.

### Public projection

The public site consumes only an approved projection. Internal comments,
tasks, reviewer-only information, and restricted evidence do not enter the
projection.

## Alternatives considered

### Direct status fields

Rejected. They cannot prove review lineage, authority, revision identity,
separation of duty, or publication integrity.

### Generic CMS editorial workflow

Rejected as the institutional authority. It models pages well but does not
adequately express research evidence, technology inputs, production
validation, governance decisions, or release authority.

### Distributed BPM or microservice workflow engine

Deferred. It introduces coordination and operational cost before multiple
institutional workflows prove the need.

### Immediate RawNode framework primitive

Deferred. Publication, research, and technology-release workflows must first
demonstrate a stable reusable contract inside the application.

## Consequences

Positive:

- publication authority is explicit and auditable;
- workflow versions remain stable;
- retries and concurrency are safe;
- private operational state stays separate from public status;
- later workflows can reuse the kernel;
- the public request path can continue using immutable projections.

Costs:

- more domain records and indexes;
- a transaction-capable production datastore is required;
- actor, role, and permission mapping must be completed before production;
- outbox processing and operational monitoring must be added;
- workflow-definition migration requires governance.

## Extraction gate

Consider moving `app/Workflow` into a RawNode primitive only after at least
three distinct workflows demonstrate the same durable contracts:

1. publication approval;
2. research finding verification;
3. RawNode release approval.

The extraction must preserve application-specific policies and state machines
outside the framework primitive.
