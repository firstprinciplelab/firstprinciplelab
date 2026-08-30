
# ADR-014 — Multi-Actor Commissioning and Security Acceptance

## Status

Accepted implementation candidate for First Principle Lab v0.11.1.

## Decision

Invitation onboarding is not considered operational merely because invitation records, passkey adapters, MFA adapters, reviewer assignments, and governance controllers exist. The running application must prove invited-member credential provisioning, organization-scoped membership, factor enrollment, action- and revision-bound step-up, explicit reviewer assignment, conflict enforcement, cross-organization denial, and offboarding.

The v0.11.1 slice therefore:

1. corrects the RawNode Auth passkey and MFA adapter signatures;
2. provisions invited identities through the institutional identity service with RawNode Hash;
3. adds purpose-separated onboarding CSRF authority;
4. binds passkey challenges correctly across browser and server;
5. makes offboarding revoke membership, sessions, and assignments;
6. adds a commissioning suite that produces integrity-addressed evidence.

## Consequences

- v0.12 Studio and Client Portal work remains blocked until real multi-actor acceptance passes.
- Browser WebAuthn ceremonies remain human- and authenticator-mediated.
- Production requires RawMongo and purpose-separated secrets.
- Existing workflow state machines remain unchanged.
