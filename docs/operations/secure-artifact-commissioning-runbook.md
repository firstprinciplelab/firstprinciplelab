# Secure Artifact Commissioning Runbook

## Modes

```text
preflight   Configuration, persistence, storage, scanner, reconciliation, and recovery readiness
acceptance  Adds worker health, 256 MB streaming, client isolation, download security, and handoff integrity
crash       Runs only against an explicitly isolated empty file outbox
recovery    Consumes evidence from an isolated metadata-and-byte restore
```

## Order

1. Apply the v0.13.1 migration.
2. Configure RawMongo and a durable byte store.
3. Configure and start ClamAV.
4. Start the file-processing worker under supervision.
5. Run `file-storage-doctor.mjs`.
6. Run commissioning in preflight mode.
7. Prepare two client organizations, one shared artifact, and one handoff package.
8. Run acceptance mode with mutation authority.
9. Run the isolated crash probe.
10. Back up metadata and bytes.
11. Restore into an isolated environment.
12. Run recovery mode and archive the signed report inventory.

## Safety

- Do not run crash mode against a live outbox containing real work.
- Do not apply quarantine cleanup without a current inventory fingerprint and written reason.
- Do not delete orphan stored bytes automatically.
- Do not treat a completed backup as evidence until restore and reconciliation pass.
