# Studio and Client Portal Operations Runbook

## Production prerequisites

- First Principle Lab institutional runtime commissioned.
- RawMongo identity, workflow, notifications, and Studio repositories active.
- Invitation-only client organization membership.
- Purpose-specific Studio and Client Portal CSRF secrets.
- Explicit client roles and permissions synchronized with RawNode Access.
- Notification worker supervised independently.

## Activation sequence

1. Run the Studio migration.
2. Run `node scripts/studio-workflow-doctor.mjs`.
3. Run `node scripts/client-portal-isolation-probe.mjs`.
4. Provision a test client organization and member.
5. Create a test engagement.
6. Confirm the internal workspace sees all internal records.
7. Confirm the client sees only client-visible records.
8. Confirm another client receives a privacy-safe denial and no count.
9. Restart the application and confirm durability.
10. Back up and restore into an isolated database.

## Incident response

If client isolation is suspected:

1. disable Client Portal traffic;
2. preserve access, audit, and projection evidence;
3. revoke affected sessions;
4. stop projection deployment;
5. compare engagement client organization to the actor organization;
6. inspect projection fingerprints and source records;
7. record an incident;
8. restore only after the isolation probe and cross-client tests pass.
