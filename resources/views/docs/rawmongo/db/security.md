---
title: Security Boundaries
description: CHAPTER 16 — Security Boundaries, Input Trust, and Operational Safety
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Security Boundaries
tags: [rawmongo, db, database]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` is a raw driver-layer command router. It does not validate command documents, sanitize pipelines, redact credentials, enforce authorization, or protect callers from dangerous server commands. Security for this module comes from careful input ownership, explicit command routing, correct client authentication setup, and disciplined logging.

### **1. Security Model at a Glance**

`Db` assumes the caller is trusted enough to build database commands.

```text picker
application input
   │
   ▼
your validation / authorization layer
   │
   ▼
Db command / helper / pipeline
   │
   ▼
MongoClient.executeCommand(...)
   │
   ▼
MongoDB server authorization + command execution
```

`Db` does not insert a validation layer between application input and MongoDB command execution.

#### **1.1 What `Db` protects**

| Area                                | Behavior                                                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Database target for normal commands | `MongoClient.executeCommand()` appends `$db` from the selected database name                                         |
| Database target for admin commands  | `executeDbAdminCommand()`, `renameCollection()`, `getLogComponents()`, and `setLogLevel()` explicitly target `admin` |
| Connection cleanup around commands  | The client releases the acquired pooled connection in `finally`                                                      |
| Unsupported runtime authentication  | `authenticate()` always throws instead of pretending to re-authenticate                                              |

#### **1.2 What `Db` does not protect**

| Area                              | Behavior                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------- |
| Command safety                    | Raw command documents are forwarded                                                               |
| Pipeline safety                   | Aggregation and watch pipelines are forwarded after only source-proven wrapper rewriting          |
| User input safety                 | No built-in sanitization                                                                          |
| Credential redaction              | No redaction in `Db`                                                                              |
| Authorization                     | No client-side privilege check before sending commands                                            |
| Dangerous administrative commands | `Db.command()` and `executeDbAdminCommand()` can send whatever command object the caller provides |
| Logging safety                    | No sensitive-field filtering before objects are logged by application code                        |

> Warning
> Treat `Db` as a privileged internal interface. Do not expose arbitrary `db.command()` or admin-command construction directly to untrusted users.

### **2. Authentication Boundary**

Authentication is handled by `MongoClient.connect()`, not by `Db`.

#### **2.1 Source-proven authentication flow**

The adjacent client implementation parses credentials from the connection string:

```js picker
const username = decodeURIComponent(parsed.username);
const password = decodeURIComponent(parsed.password);
```

Then passes credentials into the connection pool only when both username and password exist.

`Db` itself does not read, store, or negotiate credentials.

#### **2.2 `authenticate()` is not available**

`Db.authenticate()` always throws:

```text picker
authenticate() is not supported. Provide auth credentials in connection string.
```

This is a security-positive behavior because it avoids a false runtime re-authentication flow.

##### **Correct pattern**

```js picker
const client = await new MongoClient(
  'mongodb://app_user:app_password@127.0.0.1:27017/app?authSource=admin'
).connect();

const db = client.db();
```

#### **2.3 `logout()` does not revoke authentication**

`Db.logout()` returns:

```js picker
{ ok: 1 }
```

It does not:

* close sockets
* clear credentials
* alter pool state
* revoke server-side authentication
* replace the active client identity

##### **Correct shutdown pattern**

```js picker
await client.close();
```

> Warning
> Do not use `logout()` as a security boundary. It is a compatibility stub.

### **3. Credential and Secret Handling**

#### **3.1 Credentials in URLs**

The client accepts credentials in the MongoDB URL. That means application code must treat connection strings as secrets.

##### **Avoid**

```js picker
console.log(client.url);
```

##### **Prefer**

```js picker
console.log('MongoDB client configured');
```

`Db` does not redact the URL because it does not own URL parsing or logging.

#### **3.2 `addUser()` forwards raw passwords**

`Db.addUser(username, password, options)` builds:

```js picker
{
  createUser: username,
  pwd: password,
  roles: options.roles || ['readWrite'],
  ...options
}
```

That means the password is present in the command document as `pwd`.

##### **Unsafe**

```js picker
const cmd = {
  createUser: username,
  pwd: password
};

console.log(cmd); // leaks password
```

##### **Safer diagnostic**

```js picker
console.log({
  createUser: username,
  pwd: '<redacted>',
  roles
});
```

> Warning
> Never log raw `addUser()` arguments or command documents that include `pwd`.

### **4. Raw Command Surfaces**

The most powerful and highest-risk APIs in `Db` are:

* `command(command, options)`
* `runCommand(command, options)`
* `executeDbAdminCommand(command, options)`
* `createView(name, source, pipeline, options)`
* `aggregate(pipeline, options)`
* `watch(pipeline, options)`

These surfaces intentionally allow low-level database access.

#### **4.1 `command()` forwards the caller’s command**

`Db.command()` does this:

```js picker
return this.client.executeCommand(this.databaseName, command, options);
```

So caller-controlled command fields become server command fields.

##### **Safe internal use**

```js picker
await db.command({ ping: 1 });
```

##### **Unsafe public API design**

```js picker
// Do not do this.
app.post('/run-command', async (req, res) => {
  const result = await db.command(req.body);
  res.json(result);
});
```

That endpoint would allow the request body to choose the command.

#### **4.2 Admin command escape hatch**

`executeDbAdminCommand()` targets the `admin` database:

```js picker
return this.client.executeCommand('admin', command, options);
```

This is useful for trusted internal operations, but it should be protected more strictly than normal database commands.

##### **Safer pattern**

Build allowlisted command documents yourself.

```js picker
async function readLogComponents(db) {
  return db.executeDbAdminCommand({
    getParameter: 1,
    logComponentVerbosity: 1
  });
}
```

##### **Avoid**

```js picker
async function runAdminCommandFromUser(db, commandFromRequest) {
  return db.executeDbAdminCommand(commandFromRequest);
}
```

### **5. Command Targeting and `$db`**

The adjacent client builds the final command like this:

```js picker
const finalCommand = { ...command, $db: dbName };
```

#### **5.1 What this means**

Because `$db` is assigned after spreading the command object, a caller-provided `$db` field is overwritten by the selected `dbName`.

##### **Example**

```js picker
await db.command({
  ping: 1,
  $db: 'other_database'
});
```

The final command still receives `$db` from `db.databaseName`, not from the caller-provided `$db`.

#### **5.2 What this does not protect**

This does not make arbitrary command execution safe.

The caller can still control command fields such as:

```js picker
{
  dropDatabase: 1
}
```

or:

```js picker
{
  createUser: 'name',
  pwd: 'secret',
  roles: ['readWrite']
}
```

depending on the method and privileges available.

> Note
> `$db` routing is controlled by the client layer. Command content is still caller-controlled unless your application validates it before calling `Db`.

### **6. Helper Option Override Hazards**

Many `Db` helpers spread `...options` into the command document. This can turn a harmless-looking options object into command-shaping input.

#### **6.1 High-risk helpers**

| Helper                                        | Generated command fields that `options` can override |
| --------------------------------------------- | ---------------------------------------------------- |
| `createCollection(name, options)`             | `create`                                             |
| `renameCollection(from, to, options)`         | `renameCollection`, `to`, `dropTarget`               |
| `createView(name, source, pipeline, options)` | `create`, `viewOn`, `pipeline`                       |
| `createIndexes(collection, specs, options)`   | `createIndexes`, `indexes`                           |
| `dropIndex(collection, indexName, options)`   | `dropIndexes`, `index`                               |
| `getCollectionInfos(filter, options)`         | `filter`                                             |
| `setProfilingLevel(level, options)`           | `profile`                                            |
| `addUser(username, password, options)`        | `createUser`, `pwd`, `roles`                         |
| `removeUser(username, options)`               | `dropUser`                                           |

#### **6.2 Example: option object changes command target**

```js picker
await db.createCollection('safe_name', {
  create: 'different_name'
});
```

The effective command becomes:

```js picker
{
  create: 'different_name'
}
```

because `...options` is spread last.

#### **6.3 Safer pattern**

Do not pass untrusted objects directly as helper options. Build allowlisted options.

```js picker
function safeCreateCollectionOptions(input) {
  const options = {};

  if (input.capped === true) {
    options.capped = true;
  }

  if (Number.isInteger(input.size) && input.size > 0) {
    options.size = input.size;
  }

  return options;
}

await db.createCollection('events', safeCreateCollectionOptions(userInput));
```

> Warning
> Treat helper `options` as command-shaping data unless the method explicitly forwards execution options separately.

### **7. Pipeline Injection and Query-Shaping Risks**

`Db.aggregate()` and `Db.watch()` accept caller-provided pipeline arrays.

#### **7.1 `aggregate()` forwards the pipeline**

`db.aggregate(pipeline, options)` stores the pipeline in an `AggregationCursor`. When consumed, the cursor sends an aggregate command containing that pipeline.

RawMongo does not validate the pipeline in `Db`.

##### **Risk**

If untrusted users can supply arbitrary pipeline stages, they can shape what the server does within the privileges of the connected client.

##### **Safer pattern**

Construct the pipeline from known stages.

```js picker
function buildCurrentOpPipeline(includeIdle) {
  const pipeline = [{ $currentOp: {} }];

  if (!includeIdle) {
    pipeline.push({ $match: { active: true } });
  }

  return pipeline;
}

const cursor = db.aggregate(buildCurrentOpPipeline(false));
```

#### **7.2 `watch()` prepends `$changeStream`, then appends caller pipeline**

`db.watch(userPipeline, options)` eventually builds:

```js picker
[
  { $changeStream: { fullDocument: options.fullDocument || 'default' } },
  ...userPipeline
]
```

RawMongo does not validate `userPipeline`.

##### **Safer pattern**

Limit user-controlled inputs to values inside an application-built `$match`.

```js picker
function watchOperationType(db, operationType) {
  const allowed = new Set(['insert', 'update', 'replace', 'delete']);

  if (!allowed.has(operationType)) {
    throw new Error('Unsupported operation type');
  }

  return db.watch([
    { $match: { operationType } }
  ]);
}
```

### **8. Collection and Database Name Trust**

`Db` does not validate collection or database names.

Examples:

```js picker
db.collection(name);
db.createCollection(name);
db.renameCollection(fromCollection, toCollection);
db.dropCollection(name);
db.getSiblingDB(name);
```

All accept strings and route them forward.

#### **8.1 Application-owned names**

When names are hard-coded or selected from internal configuration, `Db` is appropriate.

```js picker
const users = db.collection('users');
const audit = db.getSiblingDB('audit');
```

#### **8.2 User-controlled names**

If a user can influence a database or collection name, validate it before using it.

```js picker
function assertSafeName(name) {
  if (typeof name !== 'string') {
    throw new Error('Name must be a string');
  }

  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    throw new Error('Unsupported name');
  }

  return name;
}

const collection = db.collection(assertSafeName(userInput.collection));
```

> Note
> The exact naming policy is application-specific. `Db` does not impose one.

### **9. Administrative and Destructive Operations**

Some `Db` methods can change or remove server-side state.

#### **9.1 Destructive or high-impact methods**

| Method                                          | Impact                                           |
| ----------------------------------------------- | ------------------------------------------------ |
| `dropDatabase()`                                | drops the current database                       |
| `dropCollection(name)`                          | drops one collection                             |
| `renameCollection(from, to, options)`           | renames a collection, optionally dropping target |
| `dropIndex(collectionName, indexName, options)` | drops one index                                  |
| `dropIndexes(collectionName, options)`          | drops all indexes via `'*'` unless overridden    |
| `setProfilingLevel(level, options)`             | changes profiler behavior                        |
| `setLogLevel(level, component)`                 | changes log verbosity                            |
| `addUser(username, password, options)`          | creates a database user                          |
| `removeUser(username, options)`                 | drops a database user                            |
| `executeDbAdminCommand(command, options)`       | arbitrary admin command execution                |

#### **9.2 Safer operational wrapper**

Wrap high-impact calls with your own authorization and explicit command construction.

```js picker
async function dropCollectionIfAllowed(db, actor, collectionName) {
  if (!actor.permissions.includes('drop_collection')) {
    throw new Error('Not allowed');
  }

  const safeName = assertSafeName(collectionName);
  return db.dropCollection(safeName);
}
```

#### **9.3 Avoid generic “admin action” endpoints**

Avoid patterns that accept an action name and map it directly to `Db` methods without allowlisting and validation.

```js picker
// Avoid this style.
await db[req.body.method](...req.body.args);
```

### **10. Change Stream Operational Safety**

`db.watch()` opens a long-lived change stream when consumed.

#### **10.1 Security-relevant properties**

| Behavior                                               | Security / operations implication                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| The stream is database-wide                            | It can observe changes across all collections in the database, subject to server privileges |
| The user pipeline is appended                          | Validate or construct pipeline stages yourself                                              |
| `resumeAfter` / `startAfter` are accepted from options | Treat resume tokens as sensitive operational state when they reveal stream position         |
| Event mode starts on `'change'` listener               | Attaching listeners can begin server work                                                   |
| `close()` emits `'close'`                              | Use explicit cleanup paths                                                                  |

#### **10.2 Safer stream lifecycle**

```js picker
const stream = db.watch([
  { $match: { operationType: 'insert' } }
]);

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
}
```

> Warning
> Do not leave change streams open accidentally. They can hold server-side resources after initialization.

### **11. Cursor and Resource Cleanup Safety**

`Db` itself does not own resources after construction, but the objects it returns can.

#### **11.1 Resource-owning returned objects**

| Method        | Returned object     | Cleanup                |
| ------------- | ------------------- | ---------------------- |
| `aggregate()` | `AggregationCursor` | `await cursor.close()` |
| `watch()`     | `ChangeStream`      | `await stream.close()` |

#### **11.2 Safe cleanup pattern**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);

try {
  for await (const doc of cursor) {
    console.log(doc);
  }
} finally {
  await cursor.close();
}
```

#### **11.3 Client shutdown order**

Prefer this order:

```js picker
await stream.close();
await cursor.close();
await client.close();
```

This keeps cleanup explicit and avoids depending on client shutdown to clean up higher-level resources.

### **12. Logging Guidance**

`Db` does not provide a logging abstraction or redaction layer. Application logging must avoid sensitive data.

#### **12.1 Avoid logging raw inputs to these methods**

| Method                    | Sensitive or dangerous fields  |
| ------------------------- | ------------------------------ |
| `addUser()`               | `password`, `pwd`, `roles`     |
| `command()`               | arbitrary command fields       |
| `executeDbAdminCommand()` | arbitrary admin command fields |
| `createView()`            | pipeline contents              |
| `aggregate()`             | pipeline contents              |
| `watch()`                 | pipeline, resume tokens        |
| `renameCollection()`      | namespace names                |
| `dropDatabase()`          | destructive operation          |

#### **12.2 Safer structured logging**

```js picker
console.log({
  event: 'rawmongo.db.command',
  db: db.getName(),
  commandName: Object.keys(command)[0]
});
```

Avoid logging the full `command` object unless it is known safe.

### **13. Runtime and Deployment Assumptions**

#### **13.1 Server-side runtime**

`Db` depends on adjacent modules that use:

* Node event emitters
* pooled network connections
* server-side BSON command execution
* long-lived cursors and streams

Treat it as server-side infrastructure.

#### **13.2 TLS configuration is client-level**

`Db` has no TLS option. The adjacent client creates the pool with:

```js picker
tls: this.options.tls || parsed.protocol === 'mongodb+srv:'
```

That means transport security is configured at `MongoClient`, not `Db`.

#### **13.3 Pool sizing is client-level**

`Db` has no concurrency or pool sizing knobs. Pool limits come from:

* URI query params such as `minPoolSize` and `maxPoolSize`
* or `MongoClient` constructor options

If you see pool pressure, change client configuration or application concurrency, not `Db`.

### **14. Production Security Checklist**

Use this checklist before exposing code paths that rely on `Db`.

| Check                                                                            | Why                                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Credentials are supplied through client configuration, not `authenticate()`      | `Db.authenticate()` is unsupported                      |
| Connection strings are not logged                                                | URLs may contain credentials                            |
| Raw `command()` and `executeDbAdminCommand()` are not exposed to untrusted input | They are arbitrary command surfaces                     |
| Helper `options` objects are allowlisted                                         | Many helpers spread `options` into command documents    |
| Collection/database names are validated when user-influenced                     | `Db` does not validate names                            |
| Aggregation and watch pipelines are built by application code                    | `Db` does not sanitize pipelines                        |
| Destructive methods require application-level authorization                      | `Db` does not check permissions before sending commands |
| `addUser()` inputs are never logged raw                                          | Password is placed in `pwd`                             |
| Long-lived cursors and streams are explicitly closed                             | `Db` does not own their cleanup                         |
| Admin helpers are restricted to trusted internal paths                           | Admin command surfaces are high impact                  |

### **15. Troubleshooting Matrix**

| Symptom                                                        | Likely cause                                                                       | How to confirm                                                               | Fix                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| A user-controlled request caused an unexpected command to run  | Raw request body reached `db.command()` or `executeDbAdminCommand()`               | Log only command names and trace the route to `Db`                           | Replace raw command forwarding with allowlisted operations      |
| `session` appeared inside a command document                   | A helper merged `options` into the command instead of forwarding execution options | Inspect the helper’s command shape                                           | Use `db.command(cmd, { session })` or `executeDbAdminCommand()` |
| A collection was created with an unexpected name               | `options.create` overrode the `name` argument                                      | Check the `options` object passed to `createCollection()`                    | Allowlist option keys                                           |
| `addUser()` leaked a password in logs                          | Raw args or command document were logged                                           | Search logs for `pwd` or the username                                        | Redact secrets before logging                                   |
| `logout()` did not end access                                  | It is only a compatibility stub                                                    | Client still has an active pool                                              | Use `client.close()` and rotate credentials if needed           |
| A database watch saw more data than expected                   | `db.watch()` is database-scoped                                                    | Check whether `collection.watch()` would be narrower                         | Use collection-scoped watch or a validated `$match` pipeline    |
| Pool timeout occurred during many long-running watches/cursors | Long-lived resources consumed pool capacity                                        | Look for open streams/cursors and `Connection pool wait queue timeout`       | Close streams/cursors and tune client pool size                 |
| Admin helper changed server behavior unexpectedly              | Admin commands are high-impact and not prevalidated by `Db`                        | Review calls to `setLogLevel()`, `executeDbAdminCommand()`, and user helpers | Restrict admin paths and build explicit commands                |

### **16. Confirmed Implementation Notes**

| Behavior                                                                                     | Status      | Why it matters                                                    |
| -------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `Db` does not validate, sanitize, or redact command documents                                | ✅ Confirmed | Application code owns input safety                                |
| `Db.authenticate()` always throws and instructs callers to use connection-string credentials | ✅ Confirmed | Runtime re-auth through `Db` is unsupported                       |
| `Db.logout()` returns `{ ok: 1 }` and does not close the client                              | ✅ Confirmed | It is not a security boundary                                     |
| `addUser()` places `password` into the command document as `pwd`                             | ✅ Confirmed | Avoid raw command logging                                         |
| `MongoClient.executeCommand()` assigns `$db` after spreading the command object              | ✅ Confirmed | Caller-provided `$db` is overwritten by the target database       |
| Many helper `options` objects are spread into command documents                              | ✅ Confirmed | Untrusted options can reshape commands                            |
| `aggregate()` and `watch()` accept pipelines without validation in `Db`                      | ✅ Confirmed | Pipeline construction must be application-owned                   |
| `db.watch()` is database-scoped and long-lived after consumption starts                      | ✅ Confirmed | Use explicit cleanup and narrow scope when possible               |
| TLS, authentication, and pool sizing are client-level concerns                               | ✅ Confirmed | `Db` has no transport-security or pool configuration knobs        |
| `Db` is server-side driver infrastructure, not browser-side code                             | ✅ Confirmed | It relies on Node/server driver behavior through adjacent modules |


