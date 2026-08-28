# Institutional Runtime Commissioning Runbook

## 1. Prerequisites

Install and verify v0.6.0, v0.7.0, and v0.7.1.

Configure:

```text
NODE_ENV=staging or production
FPL_IDENTITY_DRIVER=rawmongo
WORKFLOW_DRIVER=rawmongo
FPL_REQUIRE_RAWNODE_HASH=true
FPL_REQUIRE_RAWNODE_AUTH=true
FPL_REQUIRE_RAWNODE_ACCESS=true
FPL_IDENTITY_CONTEXT_MODULE=./bootstrap/institutional-context.js
FPL_APPLICATION_MODULE=<actual RawNode application bootstrap module>
FPL_COMMISSIONING_OWNER_EMAIL=<institutional owner email>
```

Use different strong secrets for identity CSRF, workflow CSRF, public projection
signing, and security audit chaining.

## 2. Bind the actual application

`bootstrap/institutional-context.js` imports the module named by
`FPL_APPLICATION_MODULE`, materializes the RawNode application, and resolves:

- RawMongo database
- Hash
- Session
- Auth
- Access
- Security
- Events
- Logger

Run:

```bash
node scripts/institutional-preflight.mjs
```

Resolve every required failure before continuing.

## 3. Migrate durable stores

```bash
node raw mongo:migrate
```

Run preflight again and confirm that every critical collection exists.

## 4. Create the real owner

Use the existing v0.7.0 owner-bootstrap command against the durable driver.
Immediately disable owner bootstrap after successful creation.

## 5. Commission HTTP authentication

Start the real application, then provide the commissioning credentials only to
the process environment:

```bash
FPL_COMMISSIONING_OWNER_PASSWORD='<temporary process-only value>' \
node scripts/institutional-http-acceptance.mjs
```

The password is never written to the commissioning report.

## 6. Prove restart durability

Before restart:

```bash
node scripts/institutional-restart-checkpoint.mjs prepare
```

Stop the application completely, restart it, then run:

```bash
node scripts/institutional-restart-checkpoint.mjs verify
```

## 7. Prove recovery

Create a backup with the existing v0.7.0 backup script. Configure an isolated,
empty restore context and run:

```bash
node scripts/institutional-recovery-drill.mjs
```

Never point the restore drill at the live authority.

## 8. Produce the full acceptance record

```bash
node scripts/institutional-commission.mjs --full
```

A successful report is written to:

```text
storage/commissioning/latest.json
```

Verify its acceptance and fingerprint:

```bash
node scripts/institutional-readiness.mjs
```

## 9. Release gate

Do not begin v0.8.0 until:

- the latest report is accepted;
- restart proof matches;
- isolated restore succeeds;
- workflow and audit authority survive restart and restore;
- the public projection matches the approved revision;
- no private workflow content appears in the public projection.
