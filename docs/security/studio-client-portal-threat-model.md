# Studio and Client Portal Threat Model

## Protected assets

```text
Client identity and membership
Engagement existence and metadata
Requirements and architecture
Deliverables and files
Client messages, reviews, and approvals
Internal risks and quality evidence
Session and factor authority
Audit and workflow history
```

## Principal threats

1. Cross-client direct-object access.
2. Client count, title, file-name, or search leakage.
3. Stale or replayed approval forms.
4. Duplicate client actions after network retry.
5. Internal-record projection leakage.
6. Sensitive client content in email or outbox payloads.
7. Direct database state mutation impersonating client approval.
8. Session fixation or revoked-client access.
9. Restart loss of approval or message authority.
10. Backup that cannot be restored.

## Mandatory controls

```text
Server-side organization scope
Client projection allowlist
Recursive restricted-field rejection
Purpose- and version-bound CSRF
Idempotency keys
Optimistic concurrency
Shared WorkflowEngine transition authority
Minimal outbox payloads
Client-safe audit projection
Two-client penetration testing
Restart probe
Isolated restore drill
```
