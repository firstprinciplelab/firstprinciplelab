# Institutional Onboarding Operations Runbook

1. Configure RawMongo, RawNode Auth, Mail, invitation secrets, CSRF, and step-up secrets.
2. Run `node raw mongo:migrate`.
3. Run `node scripts/institutional-onboarding-doctor.mjs`.
4. Start `node scripts/invitation-worker.mjs` as a dedicated supervised process.
5. Create an invitation with least-privilege roles.
6. Confirm delivery, acceptance, membership creation, and audit.
7. Enroll a passkey or MFA factor over the approved secure origin.
8. Assign a reviewer to one exact workflow revision.
9. Require a conflict declaration and step-up for high-risk transitions.
10. Test offboarding, restart durability, backup, and isolated restore.

Never print production invitation tokens to shared logs or send private review details in notification previews.
