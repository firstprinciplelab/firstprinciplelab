# Studio Artifact Lifecycle v1

## Definition

- ID: `studio-artifact`
- Version: `1.0.0`
- Subject: one immutable Studio file version
- Initial state: `UPLOAD_INTENT`

## Primary path

```text
UPLOAD_INTENT
→ CONTENT_RECEIVED
→ TYPE_VALIDATION
→ INTEGRITY_VERIFICATION
→ SECURITY_SCAN
→ CLASSIFICATION
→ INTERNAL_REVIEW
→ CLIENT_SHARE_APPROVAL
→ CLIENT_AVAILABLE
→ CLIENT_ACKNOWLEDGED
```

## Revision and terminal paths

```text
INTERNAL_REVIEW | CLIENT_SHARE_APPROVAL | CLIENT_AVAILABLE
→ REVISION_REQUIRED
→ REVISED

CONTENT_RECEIVED | TYPE_VALIDATION | INTEGRITY_VERIFICATION | SECURITY_SCAN | INTERNAL_REVIEW
→ REJECTED

CLIENT_AVAILABLE | CLIENT_ACKNOWLEDGED
→ REVOKED

CLIENT_ACKNOWLEDGED | REVOKED | REJECTED
→ RETAINED
→ DELETED
```

## Invariants

1. Content enters quarantine and never becomes client-visible directly.
2. The stored content digest is independently recomputed before promotion.
3. Declared type is not authoritative.
4. Executable signatures and configured extensions are rejected.
5. Required scanners must pass.
6. Client sharing requires a shareable classification, internal review, and client grant.
7. A client acknowledgement is bound to the exact version and organization.
8. Review and client-share approval remain separated from the uploader unless a governed exception
   is present.
9. A revision creates a new immutable version; it does not overwrite prior bytes.
10. Deletion is a governed workflow transition and an audited storage operation.
