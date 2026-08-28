# ADR-007 — Identity, Access, and Durable Workflow Integration

- **Status:** Accepted for implementation
- **Date:** 2026-08-27
- **Scope:** First Principle Lab institutional workspace

## Decision

First Principle Lab will operate authenticated institutional work through a RawNode-first identity and access boundary. RawNode Hash provides credential hashing and verification; RawNode Session owns session transport and rotation; RawNode Auth is the authentication context; RawNode Access is the authorization control plane; RawMongo persists institutional identity and workflow authority.

The public site remains anonymous and session-free. Workspace routes require an active institutional identity, active organization membership, and server-side permission checks.

## Single-owner phase

The initial institution may have one real owner holding multiple operational roles. The system will not create fictitious reviewers. High-risk same-actor approval or publication requires an explicit, time-limited, reasoned, recently authenticated governance-exception record. Exceptions are transition-specific, revision-specific, single-use, and audited.

## Durable authority

A mutable workflow state is not publication authority. Publication requires a valid definition fingerprint, transition history, review lineage, disclosure decision, revision-matched approval, authorized publish transition, and a signed or fingerprinted public projection.

## Consequences

- Production forbids memory identity persistence.
- Production fails closed when RawNode Auth, Access, Hash, Session, RawMongo, or transaction support is unavailable.
- Public projections exclude private workflow and reviewer data.
- Backup integrity and restore success are release gates.
- A second workflow is deferred until this integration is operationally proven.
