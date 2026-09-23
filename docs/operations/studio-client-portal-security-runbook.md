# Studio and Client Portal Security Acceptance Runbook

## Preflight

```bash
FPL_STUDIO_COMMISSIONING_MODE=preflight \
node scripts/studio-client-portal-commission.mjs
```

## Acceptance actors

Configure two real, independent client organizations:

```text
FPL_STUDIO_CLIENT_A_EMAIL
FPL_STUDIO_CLIENT_A_PASSWORD
FPL_STUDIO_CLIENT_A_ORGANIZATION_ID
FPL_STUDIO_CLIENT_A_ENGAGEMENT_ID

FPL_STUDIO_CLIENT_B_EMAIL
FPL_STUDIO_CLIENT_B_PASSWORD
FPL_STUDIO_CLIENT_B_ORGANIZATION_ID
FPL_STUDIO_CLIENT_B_ENGAGEMENT_ID
```

## Acceptance

```bash
FPL_STUDIO_COMMISSIONING_MODE=acceptance \
FPL_STUDIO_COMMISSIONING_ALLOW_MUTATIONS=true \
node scripts/studio-client-portal-commission.mjs
```

The accepted mutation is a bounded commissioning message. Its body is never copied into the Studio
outbox payload.

## Restart

```bash
node scripts/studio-client-portal-restart-probe.mjs
# Restart every application process.
node scripts/studio-client-portal-restart-probe.mjs --verify
```

## Recovery

1. Create a verified institutional backup.
2. Restore into an isolated empty database.
3. Point the commissioning context at the restored database.
4. Run `node scripts/studio-client-portal-recovery-readiness.mjs`.
5. Run the isolation and HTTP probes against the restored environment.

Never restore a commissioning backup over the live production authority.
