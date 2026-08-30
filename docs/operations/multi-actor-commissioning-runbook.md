
# Multi-Actor Commissioning Runbook

1. Apply v0.11.1 and run `node raw mongo:migrate`.
2. Configure distinct invitation, onboarding-CSRF, and step-up secrets.
3. Configure the approved passkey RP ID and HTTPS origin.
4. Start the application and invitation worker.
5. Create or provision a dedicated reviewer through an invitation.
6. Sign in as the reviewer and enroll a passkey and MFA factor.
7. Configure one workflow instance, exact subject revision, review role, and transition.
8. Assign the reviewer and declare `NONE` or a resolved conflict state.
9. Complete step-up for the exact workflow action and revision.
10. Run `node scripts/institutional-multi-actor-commission.mjs` in acceptance mode.
11. Archive the JSON, Markdown, and SHA-256 report artifacts.
12. Run offboarding only against a dedicated acceptance reviewer and only with explicit authorization.
