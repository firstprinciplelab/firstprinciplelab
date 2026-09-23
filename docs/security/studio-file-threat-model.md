# Studio File and Artifact Threat Model

## Protected assets

- client-confidential documents;
- deliverables;
- architecture and deployment artifacts;
- integrity metadata;
- client grants;
- signed upload and download intents;
- audit and handoff manifests.

## Primary threats

```text
Cross-client access
Broken object authorization
Path traversal
Executable upload
MIME confusion
Stored active content
Malware
Zip/archive abuse
Oversized upload
Resource exhaustion
Upload-token theft
Download-token replay
Session crossing
Integrity substitution
Version overwrite
Unreviewed client sharing
Retention bypass
Audit tampering
Backup omission
```

## Controls

- server-side organization and grant checks;
- opaque stable IDs;
- path normalization and root enforcement;
- strict extension, MIME, and signature policy;
- quarantined streaming writes;
- size and multipart-part bounds;
- SHA-256 during write and independent rehash;
- required scanner registry;
- download-only default;
- short-lived actor/session/version-bound download intents;
- immutable version lineage;
- explicit workflow review and share approval;
- retention workflow;
- append-oriented audit and durable outbox;
- isolated restore testing.

## Residual risks

- a malware scanner may not detect every threat;
- client-authorized users may intentionally disclose downloaded files;
- filesystem storage depends on the durability and security of the mounted volume;
- safe preview policy must be reviewed when adding a new MIME type;
- archive expansion is not performed by this release and must not be added without decompression
  budgets and traversal controls.
