
# Multi-Actor Acceptance Checklist

- [ ] Invitation acceptance creates a password hash through RawNode Hash.
- [ ] Invitation acceptance creates an active organization membership.
- [ ] Membership roles produce explicit permissions.
- [ ] The reviewer can sign in after invitation acceptance.
- [ ] Passkey registration uses the approved RP ID and origin.
- [ ] MFA enrollment and verification are handled by RawNode Auth.
- [ ] Factor mutations require onboarding CSRF.
- [ ] Step-up proof is bound to actor, session, action, subject, and revision.
- [ ] An explicit reviewer assignment exists.
- [ ] A blocking conflict prevents review.
- [ ] An unassigned actor is rejected.
- [ ] A cross-organization actor is rejected.
- [ ] Offboarding revokes membership, sessions, and assignments.
- [ ] Audit and outbox records survive restart.
- [ ] Backup and isolated restore preserve authority.
