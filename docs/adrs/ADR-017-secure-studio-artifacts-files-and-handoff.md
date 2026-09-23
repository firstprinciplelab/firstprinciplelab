# ADR-017 — Secure Studio Artifacts, Files, Deliverables, and Handoff

## Status

Accepted for implementation as First Principle Lab v0.13.0.

## Context

The Studio and Client Portal now share one engagement authority, enforce client-organization
isolation, and preserve workflow, audit, notification, restart, and recovery contracts. The next
material trust boundary is file content.

A database record that points to an uncontrolled local path is not a file architecture. File
handling must preserve identity, scope, classification, integrity, version, uploader, security-scan
status, download authorization, retention, revocation, and audit.

## Decision

Implement a dedicated `app/Files` bounded context and a Studio-specific artifact workflow.

Use:

- RawMongo for metadata and authority;
- a storage-driver abstraction for bytes;
- quarantine before promotion;
- streaming multipart ingestion with backpressure;
- SHA-256 during upload and independent post-upload verification;
- extension, MIME, signature, and active-content policy;
- a required malware scanner in production unless an explicit approved profile changes the rule;
- immutable file versions;
- explicit internal review and client-share approval;
- organization-scoped grants;
- short-lived, actor/session/version-bound download intents;
- safe preview allowlists;
- acknowledgement and revision history;
- retention and revocation;
- integrity-addressed handoff packages.

## Consequences

- No executable rendering by default.
- No direct public storage URL.
- No client file visibility before an approved grant and workflow transition.
- Filesystem storage is permitted in production only on an explicitly acknowledged durable shared
  volume; object storage may be added behind the same driver contract.
- A file version remains immutable after content receipt.
- A handoff package is itself a governed artifact requiring review before client availability.
