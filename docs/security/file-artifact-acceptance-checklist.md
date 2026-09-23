# File Artifact Security Acceptance Checklist

```text
[ ] RawMongo metadata driver is active
[ ] Durable non-memory byte store is active
[ ] Metadata transactions are required
[ ] Purpose-specific file secrets are distinct
[ ] ClamAV is healthy and required
[ ] File worker heartbeat is current
[ ] Expired processing leases are reclaimable
[ ] Stale workers cannot complete reclaimed records
[ ] Large uploads stream without whole-file buffering
[ ] Event-loop p99 remains inside the approved budget
[ ] Metadata and storage reconcile
[ ] Missing promoted bytes are zero
[ ] Duplicate storage references are zero
[ ] Cross-client artifact access is denied privately
[ ] Download tokens are one-time and session-bound
[ ] Grant revocation interrupts long downloads within the configured recheck window
[ ] Handoff manifest and every included file verify
[ ] Dead-letter replay requires recent authentication and reason
[ ] Quarantine cleanup is fingerprint-bound and audited
[ ] Metadata and bytes are backed up
[ ] Isolated restore passes reconciliation
```
