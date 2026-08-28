# Identity, Access, and Durable Workflow Runbook

## Development

```bash
FPL_IDENTITY_DRIVER=memory \
WORKFLOW_DRIVER=memory \
FPL_ALLOW_OWNER_BOOTSTRAP=true \
node raw serve
```

Create the development owner:

```bash
FPL_OWNER_PASSWORD='use-a-long-development-password' \
node scripts/fpl-owner-create.mjs \
  --driver memory \
  --email owner@example.test \
  --name 'Institution Owner'
```

Memory identities are process-local and are not production authority.

## Production bindings

Provide `FPL_IDENTITY_CONTEXT_MODULE`, exporting the application database and RawNode services:

```js
export default async function context() {
  return {
    app,
    database: app.db(),
    hash: app.hash(),
    auth: app.auth(),
    access: app.access(),
    security: app.security(),
  };
}
```

Required environment:

```text
NODE_ENV=production
FPL_IDENTITY_DRIVER=rawmongo
WORKFLOW_DRIVER=rawmongo
FPL_REQUIRE_RAWNODE_AUTH=true
FPL_REQUIRE_RAWNODE_ACCESS=true
FPL_REQUIRE_RAWNODE_HASH=true
FPL_ALLOW_OWNER_BOOTSTRAP=true       # only during the one-time bootstrap
FPL_PUBLIC_PROJECTION_SECRET=...
WORKFLOW_CSRF_SECRET=...
```

After owner creation, disable `FPL_ALLOW_OWNER_BOOTSTRAP` and restart.

## Migrations

```bash
node raw mongo:migrate
```

## Diagnostics

```bash
node scripts/identity-workflow-doctor.mjs
node scripts/workflow-doctor.mjs
```

## Backup and restore proof

```bash
node scripts/institutional-backup.mjs pre-deployment
node scripts/institutional-restore.mjs storage/backups/institutional/<file>.json.gz
```

Restore into an isolated empty database first. Verify identities, memberships, sessions, governance exceptions, audit chain, outbox, workflow transitions, approvals, and public projection before declaring recovery successful.
