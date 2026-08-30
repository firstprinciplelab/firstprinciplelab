# ADR-013 — Invitation-Only Onboarding, Step-Up Authentication, and Multi-Actor Governance

## Status
Accepted implementation candidate for First Principle Lab v0.11.0.

## Decision
First Principle Lab will onboard institutional actors only through authorized, expiring, single-use invitations. High-risk actions use RawNode Auth passkeys or MFA through application adapters. Reviewer authority requires a revision-bound assignment and a non-blocking conflict declaration in addition to role and permission checks.

## Consequences
- No public self-registration.
- Broad roles do not independently authorize sensitive reviews.
- Passkey and MFA cryptography remain owned by RawNode Auth.
- Step-up receipts are actor-, session-, action-, subject-, and revision-bound.
- Offboarding revokes future authority without rewriting historical reviews.
- Invitation delivery uses the durable outbox and remains separately supervised.
