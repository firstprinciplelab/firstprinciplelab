# Studio Handoff Package Runbook

A handoff is a generated `tar.gz` containing:

```text
manifest.json
files/<asset-id>/<safe-filename>
```

The manifest records:

- engagement identity and version;
- client organization;
- file asset and version IDs;
- safe filenames;
- detected content types;
- byte lengths;
- SHA-256 digests;
- classifications;
- package fingerprint.

## Procedure

1. Ensure every selected source is `CLIENT_AVAILABLE` or `CLIENT_ACKNOWLEDGED`.
2. Request the handoff with an idempotency key.
3. Let the file worker claim and build it.
4. The generated package enters the normal artifact workflow.
5. Process, scan, classify, review, and approve the generated package.
6. Share it through a client grant.
7. Record client acknowledgement.
8. Preserve the manifest fingerprint in the engagement handoff record.

A generated handoff is never automatically public or automatically available to the client.
