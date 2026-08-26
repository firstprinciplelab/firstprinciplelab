---
title: Production Governance
description: CHAPTER 20 — Production Governance, Review Standards & Operational Controls
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Production Governance
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter defines team-level controls for using `Migrator` safely in production projects. It does **not** introduce new APIs. It turns the shipped module’s behavior into review standards, release gates, and operational rules that teams can apply around RawMongo migrations.

The core governance rule is simple: because `Migrator` executes trusted `.js` files and records success by filename only, migration changes should be reviewed like privileged deployment code, not like ordinary application helpers.

---

### **1. Governance Model**

`Migrator` is a small runner with a high-trust execution boundary.

It can:

* load JavaScript files from disk,
* execute code inside the current Node.js process,
* mutate MongoDB through whatever the migration’s `up()` method does,
* record migration success in the `migrations` collection.

It does **not** provide:

* sandboxing,
* checksums,
* rollback orchestration,
* real batch rollback,
* cross-process locking,
* transaction wrapping,
* automatic repository hardening,
* module-level validation before import.

That means production safety must come from **process discipline** around the module.

---

### **2. Production Control Matrix**

| Control area | Required policy                                                                             | Why it matters                                      |
| ------------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Authorship   | Migration files must be reviewed by someone who understands the affected data model         | Files are executable code                           |
| Naming       | Filenames must be stable, lexically sortable, and globally unique per repository collection | Filename controls order and identity                |
| Runtime      | Migrations must run in a dedicated deployment job or controlled startup phase               | Avoids accidental concurrent app-instance execution |
| Target DB    | The effective database must be known before `run()` executes                                | Base `run()` uses global `Mongo` wiring             |
| Repository   | `migrations.migration` should be uniquely indexed in production                             | Prevents duplicate bookkeeping rows                 |
| Idempotency  | `up()` should tolerate safe retries whenever possible                                       | Repository insert can fail after side effects       |
| Verification | Critical effects must be verified after `run()`                                             | Repository rows do not prove indexes/data exist     |
| Rollback     | Rollback must be explicit and reviewed                                                      | Base `Migrator` never calls `down()`                |

> **Warning**
> The repository row is a bookkeeping signal. It is not proof that the migration’s intended database state exists.

---

### **3. Migration Pull Request Checklist**

Every pull request that adds or changes migration files should answer these questions.

| Review question                                                                      | Required answer    |
| ------------------------------------------------------------------------------------ | ------------------ |
| Is the file a top-level `.js` file in the intended migration folder?                 | Yes                |
| Is the filename lexically sortable?                                                  | Yes                |
| Is the filename globally unique across all folders that target the same DB?          | Yes                |
| Has the file avoided top-level database side effects?                                | Yes                |
| Does the default export instantiate with `new` and no arguments?                     | Yes                |
| Does the instance expose `up()`?                                                     | Yes                |
| Is `up()` retry-safe or clearly documented as non-repeatable?                        | Yes                |
| Are critical indexes created through fail-fast APIs instead of warning-only helpers? | Yes, when required |
| Does the migration stay on the same DB binding path as the migrator?                 | Yes                |
| Is `down()` either meaningful or intentionally omitted?                              | Yes                |
| Are post-run verification steps documented?                                          | Yes                |

#### **Recommended PR template section**

```md picker
## RawMongo Migration Review

- [ ] Filename is timestamp-prefixed and stable.
- [ ] Filename basename is unique across all target migration folders.
- [ ] No database mutation happens at module top level.
- [ ] Default export is constructible with no arguments.
- [ ] `up()` is retry-safe or the non-repeatable risk is explained.
- [ ] Critical indexes use fail-fast direct collection calls.
- [ ] Target database binding is intentional.
- [ ] Verification query or smoke check is included.
- [ ] Rollback/recovery plan is documented when needed.
```

---

### **4. Migration Risk Classification**

Not every migration carries the same operational risk. Classify each migration before deployment.

| Risk level | Examples                                                                         | Required controls                                            |
| ---------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Low        | Add non-unique index, add optional metadata, create empty helper collection      | Normal review, second-run no-op check                        |
| Medium     | Backfill fields, add TTL index, drop unused index                                | Idempotency review, post-run verification                    |
| High       | Add unique index, rewrite large data sets, delete documents, drop collection     | Dedicated runbook, backup/restore plan, fail-fast checks     |
| Critical   | Multi-tenant migration, irreversible data transformation, production-only repair | Senior review, staging rehearsal, explicit operator approval |

> **Tip**
> Unique indexes and destructive data changes should almost always be treated as high-risk migrations.

---

### **5. Release Gate Checklist**

Before running `Migrator` in production, verify these gates.

### **5.1 Environment gate**

| Check                                                                                    | Required state |
| ---------------------------------------------------------------------------------------- | -------------- |
| `MONGO_URL` or equivalent config points to the intended DB                               | Confirmed      |
| Only one migration job is running for that target DB                                     | Confirmed      |
| Deployment process has access to the expected migration folder                           | Confirmed      |
| Migration folder contains only intended top-level `.js` migration files                  | Confirmed      |
| Application traffic is compatible with the pre-migration and post-migration schema state | Confirmed      |

### **5.2 Repository gate**

| Check                                                                | Required state |
| -------------------------------------------------------------------- | -------------- |
| `migrations` collection is readable                                  | Confirmed      |
| Duplicate `migration` names do not exist                             | Confirmed      |
| Unique index on `migration` exists or the team has accepted the risk | Confirmed      |
| Pending list matches the expected release files                      | Confirmed      |

### **5.3 Execution gate**

| Check                                               | Required state |
| --------------------------------------------------- | -------------- |
| Client is connected before `run()`                  | Confirmed      |
| `migrationsPath` is explicit in deployment scripts  | Confirmed      |
| Logging output is captured by the deployment system | Confirmed      |
| Failure exits non-zero                              | Confirmed      |
| Client closes in `finally`                          | Confirmed      |

### **5.4 Verification gate**

| Check                                                     | Required state |
| --------------------------------------------------------- | -------------- |
| Repository row exists for each expected migration         | Confirmed      |
| Critical indexes exist                                    | Confirmed      |
| Critical collections exist                                | Confirmed      |
| Backfilled data satisfies the expected filter/count check | Confirmed      |
| Second run is a clean no-op                               | Confirmed      |

---

### **6. Standard Production Runbook**

A conservative production runbook should look like this.

```text picker
1. Confirm target database and migration folder.
2. Preview pending migrations.
3. Confirm no duplicate repository rows.
4. Run repository hardening if needed.
5. Run migrations once.
6. Verify repository rows.
7. Verify application-specific DB effects.
8. Run a second no-op check.
9. Close the client and archive logs.
```

#### **Example operator notes**

```md picker
## Migration Run Notes

Target DB:
Migration folder:
Expected pending files:

Pre-run checks:
- Repository readable:
- Duplicate rows:
- Unique repository index:
- Critical collections/indexes before run:

Run result:
- Completed:
- Failed file, if any:
- Last visible log line:

Post-run checks:
- Repository rows:
- Critical indexes:
- Critical data checks:
- Second run no-op:
```

> **Warning**
> A second run should report `Nothing to migrate.` when the repository and filesystem agree. If it does not, stop and investigate before continuing deployment.

---

### **7. Safe Logging Policy**

`Migrator` logs progress directly through `console.log`. It does not expose a structured logger or redaction layer.

#### **Built-in log categories**

| Message type     | Example                                     | Sensitivity |
| ---------------- | ------------------------------------------- | ----------- |
| No-op            | `Nothing to migrate.`                       | Low         |
| Pending count    | `Found 3 pending migrations.`               | Low         |
| Per-file start   | `Migrating: 20260101090000_create_users.js` | Medium      |
| Per-file success | `Migrated:  20260101090000_create_users.js` | Medium      |

Migration filenames can reveal internal features, rollout order, or repair names. Treat logs as operational records, not public output.

#### **Logging rules**

* Do not print raw MongoDB connection strings.
* Do not dump environment variables from migration scripts.
* Capture migration output in deployment logs.
* Keep logs long enough to debug failed releases.
* Avoid putting secrets, customer names, or sensitive issue details into migration filenames.

---

### **8. Standard Failure Response**

When a migration fails, the response depends on where it failed.

### **8.1 Failure before `up()` completes**

Likely causes:

* import error,
* invalid default export,
* constructor error,
* missing `up()`,
* exception inside `up()`.

Expected repository state:

* failed file is not recorded,
* later files are not executed.

Response:

```text picker
1. Identify the failed filename from the last `Migrating:` log.
2. Inspect actual DB state for partial changes.
3. Make the migration safe to rerun or clean up partial effects.
4. Rerun the migrator only after the expected state is understood.
```

### **8.2 Failure after `up()` completes but before repository record**

Likely causes:

* repository insert failure,
* duplicate key error after adding unique index,
* connection failure during record insert.

Expected repository state:

* side effects may exist,
* filename may still be pending.

Response:

```text picker
1. Verify the actual intended DB effects.
2. If effects are complete, backfill the repository row manually.
3. If effects are partial, repair the database or make `up()` retry-safe.
4. Do not blindly rerun destructive migrations.
```

### **8.3 Repository row exists but effect is missing**

Likely causes:

* manual repository edit,
* warning-only `Schema` index failure,
* migration code did not do what the filename implied.

Response:

```text picker
1. Do not edit the old applied file in place.
2. Write a new forward repair migration.
3. Verify the repair effect.
4. Keep the original repository history intact unless it is known to be corrupt.
```

---

### **9. Change Management Rules**

### **9.1 Rules for new migration files**

| Rule                                           | Reason                                    |
| ---------------------------------------------- | ----------------------------------------- |
| Use a timestamp prefix                         | Matches lexical ordering                  |
| Include a descriptive suffix                   | Makes logs and history understandable     |
| Use package/domain prefix in monorepos         | Avoids basename collisions                |
| Keep helpers outside the migration folder root | Prevents accidental execution             |
| Keep migration files immutable after release   | Filename-only history cannot detect edits |

### **9.2 Rules for modifying existing migration files**

| File state                                | Allowed action                                         |
| ----------------------------------------- | ------------------------------------------------------ |
| Not released and not applied anywhere     | Edit normally                                          |
| Applied only in disposable local/test DBs | Edit only after resetting those DBs                    |
| Applied in shared staging                 | Prefer a new migration unless the environment is reset |
| Applied in production                     | Do not edit; write a new forward migration             |

> **Warning**
> Editing an already applied file does not make it pending again. The runner only checks whether the filename appears in the repository.

---

### **10. Recommended Team Standards**

A mature RawMongo project should define these standards in its engineering handbook.

#### **10.1 Naming standard**

```text picker
YYYYMMDDHHmmss_<domain>_<action>.js
```

Examples:

```text picker
20260101090000_core_create_users.js
20260101100000_billing_add_invoice_indexes.js
20260101110000_sessions_add_expiry_index.js
```

#### **10.2 Folder standard**

```text picker
database/
  migrations/
    20260101090000_core_create_users.js

database/
  migration_helpers/
    indexes.js
```

Do not put helper `.js` files directly in `database/migrations`.

#### **10.3 Authoring standard**

```js picker
export default class DescriptiveMigrationName {
  async up() {
    // all mutations here
  }

  async down() {
    // optional manual rollback helper
  }
}
```

#### **10.4 Verification standard**

Each non-trivial migration should include a short verification snippet in the PR or release notes.

Example:

```js picker
const indexes = await Mongo.collection('sessions').listIndexes();

console.log(
  indexes.some((idx) => {
    return idx.key?.expires_at === 1 && idx.expireAfterSeconds === 0;
  })
);
```

---

### **11. Production Readiness Scorecard**

Use this scorecard before adopting `Migrator` in a production service.

| Area         | Question                                       | Score |
| ------------ | ---------------------------------------------- | ----: |
| Runtime      | Do migrations run in one dedicated job per DB? | 0 / 1 |
| Config       | Is the target DB explicit and reviewed?        | 0 / 1 |
| Repository   | Is `migration` uniquely indexed?               | 0 / 1 |
| Files        | Are migration basenames globally unique?       | 0 / 1 |
| Authoring    | Are migrations retry-safe where possible?      | 0 / 1 |
| Verification | Are critical effects checked after run?        | 0 / 1 |
| Recovery     | Is there a written failure playbook?           | 0 / 1 |
| Logging      | Are migration logs captured securely?          | 0 / 1 |

#### **Suggested interpretation**

| Score | Meaning                                       |
| ----: | --------------------------------------------- |
|   0–3 | Not ready for production migration automation |
|   4–6 | Usable with manual operator supervision       |
|   7–8 | Strong operational posture                    |

---

### **12. Governance Anti-Patterns**

| Anti-pattern                                        | Why it is risky                                            |
| --------------------------------------------------- | ---------------------------------------------------------- |
| “Just run migrations on every app startup”          | Multiple instances can race                                |
| “Delete the repo row and try again”                 | May rerun non-idempotent changes                           |
| “Edit the old migration file”                       | Filename-only history will not detect the edit             |
| “Trust the repository row as proof”                 | Effects may be missing or partial                          |
| “Use `Schema` for every index no matter what”       | `Schema` warns on index failure instead of throwing        |
| “Use provider helper bindings without testing them” | Some helper constructors do not align with class contracts |
| “Put helper `.js` files in the migration folder”    | The runner may execute them as migrations                  |
| “Use duplicate basenames in different folders”      | Repository identity ignores folder path                    |

---

### **13. Minimal Governance Policy**

Teams that want a compact policy can adopt this:

```md picker
# RawMongo Migration Policy

1. All migrations must be reviewed as privileged deployment code.
2. Migration filenames must be timestamp-prefixed, immutable, and globally unique per target database.
3. Migration files must default-export a constructible class with `up()`.
4. No database mutation may happen at module top level.
5. Production migrations must run from one dedicated job per target database.
6. The `migrations.migration` field should be uniquely indexed in production.
7. Critical indexes must be verified after migration.
8. Applied production migrations must not be edited; repairs must be new forward migrations.
9. Rollback is manual unless a separate reviewed rollback tool exists.
10. Repository edits require verification of actual database state first.
```

---

### **14. Chapter Summary**

`Migrator` is intentionally small, so production reliability depends on governance around it. The most important controls are filename discipline, single-runner execution, explicit database targeting, repository hardening, retry-safe migration bodies, and post-run verification of real database effects.

A team that treats migration files as privileged deployment artifacts will get predictable behavior from the module. A team that treats them as casual scripts can easily create history drift, duplicate execution, or false-success states.


