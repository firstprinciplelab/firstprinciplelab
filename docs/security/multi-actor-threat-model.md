
# Multi-Actor Onboarding Threat Model

Threats covered by this slice include invitation theft, invitation replay, account pre-existence confusion, passwordless account creation without a hash, CSRF against factor enrollment, WebAuthn challenge mismatch, MFA adapter signature mismatch, stale-revision review, unassigned reviewers, organization-crossing assignments, conflict-of-interest bypass, step-up replay, stale sessions, and incomplete offboarding.

Security invariants:

- invitation tokens are HMAC-protected, expiring, revocable, and single-use;
- invitation acceptance provisions credentials through the institutional identity service;
- factor and step-up mutations require purpose-bound CSRF proof;
- RawNode Auth owns passkey and MFA cryptography;
- assignments are organization-, workflow-, actor-, role-, and revision-bound;
- blocking conflicts fail closed;
- offboarding removes active authority without rewriting history.
