# Secure File Lifecycle Operations Runbook

## Production prerequisites

```text
FPL_FILE_DRIVER=rawmongo
FPL_FILE_STORAGE_DRIVER=filesystem
FPL_FILE_FILESYSTEM_PRODUCTION_ACK=true
FPL_FILE_REQUIRE_TRANSACTIONS=true
FPL_FILE_REQUIRE_MALWARE_SCANNER=true
FPL_FILE_CLAMAV_ENABLED=true
```

Use a durable shared volume when the filesystem driver is active. The volume must have independent
backup, encryption, capacity monitoring, and restore procedures.

## Startup sequence

1. Apply migrations.
2. Verify storage directories and permissions.
3. Verify RawMongo collection and index readiness.
4. Verify ClamAV connectivity.
5. Run `file-worker-doctor.mjs`.
6. Start the separately supervised file-processing worker.
7. Upload a non-sensitive acceptance fixture.
8. Confirm type, integrity, scan, classification, and internal-review state.
9. Review and share the exact version with a test client organization.
10. Create and consume a one-time download intent.

## Incident: scanner unavailable

- stop new client-share approvals;
- keep uploaded content in quarantine;
- stop or pause the processing worker;
- preserve outbox and audit evidence;
- restore scanner health;
- replay processing through the existing outbox record;
- never bypass the required scanner by editing file state.

## Incident: suspected cross-client exposure

- revoke grants and download intents;
- revoke affected sessions;
- preserve audit and access evidence;
- verify engagement and client organization IDs;
- run the client-isolation and download-intent probes;
- do not re-enable access until the affected projection and grant paths are verified.
