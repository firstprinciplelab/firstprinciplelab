# ADR-018 — Secure Artifact Commissioning and Storage Acceptance

## Status

Accepted for implementation as First Principle Lab v0.13.1.

## Context

v0.13.0 introduced secure Studio artifacts, streaming upload, immutable versions, quarantine,
content policy, ClamAV support, client grants, one-time download intents, acknowledgements, and
handoff packages. Those contracts are not production evidence until exercised against the actual
RawMongo authority, durable byte store, malware scanner, supervised workers, client organizations,
and recovery environment.

## Decision

Add an operational file control plane and a commissioning suite that proves:

- metadata-to-byte reconciliation;
- storage readability, writability, and capacity;
- required scanner health;
- durable worker heartbeat, lease reclamation, and fencing;
- bounded large-file streaming and event-loop delay;
- cross-client file isolation;
- one-time, session-bound download intents;
- handoff archive and manifest integrity;
- metadata and byte backup plus isolated restore evidence;
- governed dead-letter replay and quarantine cleanup.

The implementation remains in the modular monolith. Background file processing runs as a
separately supervised process and uses RawMongo lease/fencing semantics.

## Consequences

- File availability claims become evidence-based and environment-specific.
- A byte store without metadata, or metadata without bytes, becomes an explicit operational fault.
- Dead letters and orphan bytes are preserved until governed action.
- Production acceptance remains blocked until an isolated restore passes.
- Object-storage support is an adapter contract; no external provider dependency is introduced.
