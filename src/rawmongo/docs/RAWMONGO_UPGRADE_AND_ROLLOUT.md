# RawMongo Enterprise Upgrade and Rollout

## Principle

Apply the upgrade as an additive overlay against the exact uploaded known-good RawMongo tree. Do not replace application connection credentials or silently enable strict policies in the first deployment.

## 1. Backup and compatibility capture

1. Commit or archive the current RawMongo directory.
2. Record the current production configuration and profile.
3. Run the supplied compatibility gate against the untouched baseline.
4. Keep the generated overlay manifest and checksums with the deployment artifact.

The overlay installer creates timestamped backups before replacing files.

## 2. Apply code with compatibility behavior

Deploy the code first with:

```dotenv
MONGO_PROFILE=compat
MONGO_GLOBAL_MODEL_BINDING=true
MONGO_AUDIT_REQUIRED=false
MONGO_DEPLOYMENT_BARRIER=false
MONGO_DESTRUCTIVE_INTENT_POLICY=allow
```

Run existing application tests and compare query results, pool behavior, migrations, and model serialization.

## 3. Create control-plane indexes

Run:

```text
node raw migrate
```

The migration `20260804000000_upgrade_rawmongo_enterprise_control_plane.js` creates/adds indexes for audit, outbox, deployment instances, online migrations, and durable backfills. Its rollback removes only the added indexes; it does not delete audit or recovery records.

## 4. Enable enterprise visibility

Move to `MONGO_PROFILE=enterprise` and enable:

- tracing;
- flight recorder;
- bounded metrics;
- health probes;
- named connection manager;
- model declaration generation.

Inspect:

```text
node raw mongo:doctor
node raw mongo:health --deep
node raw mongo:connections
node raw mongo:resources
node raw mongo:descriptors
node raw mongo:metrics
```

## 5. Enable consistency services

Enable transaction-aware cache invalidation and outbox processing. Configure a purpose-specific audit key before setting `MONGO_AUDIT_REQUIRED=true`. Verify the chain:

```text
node raw mongo:audit:verify --strict
node raw mongo:outbox:status
```

## 6. Move to production policy

Set `MONGO_PROFILE=production`, disable global model binding, and select `audit` or `require` destructive-intent policy. Confirm application code resolves named/scoped connections instead of relying on process-global model state.

## 7. Enable deployment barriers and online migrations

Every live application instance should heartbeat its supported schema range. Only after all running builds report compatible ranges should contract/destructive migration phases execute.

Use expand-and-contract:

1. expand schema/indexes;
2. deploy code that can read both shapes;
3. run durable backfill;
4. verify counts and samples;
5. activate new reads/writes;
6. confirm all old builds drained;
7. contract obsolete fields/indexes under explicit capability.

## 8. Strict mode

Strict mode should be the final stage. It rejects unknown command semantics, unsafe wire flags, missing destructive intent, and configuration violations that compatibility profiles may only report.

## Rollback

Code rollback:

- stop new admissions;
- drain RawMongo clients;
- restore files from the installer backup;
- retain enterprise control-plane records;
- restart using the previous profile/configuration.

Database rollback:

- prefer forward repair;
- do not delete audit/outbox/backfill state as a routine rollback;
- use migration-specific rollback only when explicitly supported;
- never contract schema while live builds still depend on it.

## Live validation

Before production traffic, run against a disposable or dedicated integration database:

```bash
RAWMONGO_INTEGRATION_URI='mongodb://...' \
RAWNODE_BSON_ENTRY='/absolute/path/to/raw-bson/src/index.js' \
RAWMONGO_BASELINE_ROOT='/absolute/path/to/baseline' \
node tools/run-tests.js
```

The live suite performs production-profile CRUD, receives a response larger than its configured inbound high-water mark, runs deep health, and validates transactions when the connected topology supports them.
