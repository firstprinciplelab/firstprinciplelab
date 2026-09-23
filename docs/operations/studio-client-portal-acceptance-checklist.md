# Studio and Client Portal Acceptance Checklist

```text
[ ] Studio driver is RawMongo in production
[ ] Transactions are required
[ ] Development actor fallback is disabled
[ ] Studio, Client CSRF, and projection secrets are distinct
[ ] Studio collections and indexes exist
[ ] Two independent client accounts exist
[ ] Two independent client organizations exist
[ ] Both memberships are active
[ ] Own engagement routes succeed
[ ] Foreign engagement routes deny privately
[ ] Portal lists expose no foreign title, ID, or count
[ ] Projection failure injection is rejected
[ ] Client message is idempotent
[ ] Client audit is idempotent
[ ] Client outbox is idempotent
[ ] Outbox contains no message body
[ ] Stale engagement version is rejected
[ ] Client approval uses the shared WorkflowEngine
[ ] Client-visible history contains only approved fields
[ ] Restart probe passes
[ ] Backup restores into an isolated authority
[ ] Isolation probes pass after restore
```
