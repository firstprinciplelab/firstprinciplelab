---
title: RawMongo Db Main Features
description: Complete production reference for RawMongo Db database-level access, commands, collection management, indexes, views, change streams, profiling, diagnostics, and shell compatibility.
version: 1.x
category: RawMongo
canonical: /docs/1.x/rawmongo/db/features
---

**RawMongo Db** is the database-level driver surface in RawMongo. It is responsible for database-scoped commands and workflows: collection access, collection lifecycle, database statistics, raw commands, admin handoff, index management, database-wide change streams, database-level aggregation, shell compatibility helpers, views, collection metadata, profiling, logging diagnostics, and legacy compatibility methods.

This page documents the current `Db` API and shows how to use it safely in production RawNode applications.

```js picker
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

await db.createCollection('events');
await db.createIndex('events', { type: 1, created_at: -1 });

const events = await db.events
  .find({ type: 'login' })
  .sort({ created_at: -1 })
  .limit(25)
  .toArray();

const stats = await db.stats({ scale: 1024 * 1024 });
```

---

### Feature map

| Feature area | Methods |
|---|---|
| Database identity | `db.client`, `db.databaseName`, `db.options`, `db.readPreference`, `db.readConcern`, `db.writeConcern` |
| Collection access | `collection()`, `getCollection()` |
| Collection lifecycle | `createCollection()`, `dropCollection()`, `renameCollection()`, `collections()` |
| Database lifecycle | `dropDatabase()`, `stats()` |
| Commands | `command()`, `runCommand()`, `executeDbAdminCommand()` |
| Admin bridge | `admin()` |
| Index management | `createIndex()`, `createIndexes()`, `dropIndex()`, `dropIndexes()`, `listIndexes()`, `indexInformation()` |
| Legacy user helpers | `addUser()`, `removeUser()`, `authenticate()`, `logout()` |
| Change streams | `watch()` |
| Database aggregation | `aggregate()` |
| Shell compatibility | `getMongo()`, `getName()`, `getCollection()`, `getSiblingDB()`, `runCommand()` |
| Views and metadata | `createView()`, `getCollectionInfos()`, `getCollectionNames()` |
| Profiling | `listCommands()`, `getProfilingStatus()`, `setProfilingLevel()` |
| Logging diagnostics | `getLogComponents()`, `setLogLevel()` |
| Shell-only stubs | `printShardingStatus()`, `commandHelp()` |

---

### Entry points

#### `Mongo.db(name)`

Returns a shell-style database proxy backed by `Db`.

```js picker
const db = Mongo.db('app');

await db.users.find({ active: true }).toArray();
await db.runCommand({ ping: 1 });
```

This is the most ergonomic style for application code, scripts, seeders, and admin tools.

#### `Mongo.rawDb(name)`

Returns the unproxied `Db` instance.

```js picker
const db = Mongo.rawDb('app');

await db.collection('users').findOne({ email: 'alice@example.com' });
await db.command({ dbStats: 1 });
```

Use this when exact native-driver-style object behavior matters.

#### `client.db(name)`

Returns a `Db` from a `MongoClient`.

```js picker
const client = Mongo.client();
const db = client.db('app');

await db.collection('users').insertOne({ name: 'Alice' });
```

This is the most direct migration path for developers coming from the MongoDB Native Node.js Driver.

---

### Database identity and options

A `Db` instance carries the current client, database name, and database-level options.

```js picker
const db = Mongo.rawDb('app');

console.log(db.databaseName); // "app"
console.log(db.readPreference);
console.log(db.readConcern);
console.log(db.writeConcern);
```

The constructor stores:

```txt
client
 databaseName
 options
 readPreference
 readConcern
 writeConcern
```

These values help downstream `Collection` instances inherit database context.

---

### Collection access

#### `db.collection(name, options)`

Returns a `Collection` instance for the selected database.

```js picker
const users = db.collection('users');

await users.insertOne({
  name: 'Alice',
  active: true,
  created_at: new Date(),
});
```

You can pass collection-level options:

```js picker
const users = db.collection('users', {
  readConcern: { level: 'majority' },
  writeConcern: { w: 'majority' },
});
```

#### `db.getCollection(name)`

`getCollection()` is an alias for `collection()` and is especially useful for shell parity or collection names that collide with real `Db` method names.

```js picker
const logs = db.getCollection('system.profile');
const stats = db.getCollection('stats');
```

In shell-style mode, dynamic properties are ideal for normal names:

```js picker
await db.users.find({ active: true }).toArray();
```

Use `getCollection()` for special names:

```js picker
await db.getCollection('analytics.events').find({}).toArray();
```

---

### Collection lifecycle management

#### `db.createCollection(name, options)`

Creates a collection explicitly.

```js picker
await db.createCollection('audit_logs');
```

With options:

```js picker
await db.createCollection('events', {
  capped: true,
  size: 10 * 1024 * 1024,
});
```

#### `db.dropCollection(name)`

Drops a collection.

```js picker
await db.dropCollection('temporary_imports');
```

Production guidance:

```js picker
if (process.env.NODE_ENV !== 'production') {
  await db.dropCollection('temporary_imports');
}
```

#### `db.renameCollection(fromCollection, toCollection, options)`

Renames a collection by running the `renameCollection` command against the admin database.

```js picker
await db.renameCollection('jobs', 'background_jobs', {
  dropTarget: false,
});
```

`dropTarget` controls whether an existing target collection can be replaced.

```js picker
await db.renameCollection('daily_import_tmp', 'daily_import', {
  dropTarget: true,
});
```

#### `db.collections(options)`

Lists collections and returns `Collection` instances.

```js picker
const collections = await db.collections();

for (const collection of collections) {
  console.log(collection.collectionName);
}
```

Use `getCollectionInfos()` when you want raw metadata instead of `Collection` objects.

---

### Database lifecycle

#### `db.dropDatabase()`

Drops the current database.

```js picker
await db.dropDatabase();
```

This is destructive. In production code, guard it carefully:

```js picker
if (process.env.ALLOW_DB_DROP === 'true') {
  await db.dropDatabase();
}
```

#### `db.stats(options)`

Returns database statistics using `dbStats`.

```js picker
const stats = await db.stats();
```

Use `scale` to normalize sizes:

```js picker
const statsMb = await db.stats({ scale: 1024 * 1024 });
```

Production use cases:

- database health dashboards
- storage monitoring
- operational reports
- internal admin endpoints
- capacity planning

---

### Raw commands

#### `db.command(command, options)`

Runs a database-level command against the current database.

```js picker
const result = await db.command({ ping: 1 });
```

With command options:

```js picker
const result = await db.command(
  { collStats: 'users' },
  { readPreference: 'primaryPreferred' }
);
```

Use `command()` for low-level server functionality that does not need a dedicated wrapper yet.

#### `db.runCommand(command, options)`

Alias for `command()`, matching mongosh naming.

```js picker
await db.runCommand({ dbStats: 1 });
```

#### `db.executeDbAdminCommand(command, options)`

Executes a command against the admin database.

```js picker
const result = await db.executeDbAdminCommand({ ping: 1 });
```

Most application code should use `db.admin()` for admin operations, but this method exists as an internal/legacy helper.

---

### Admin bridge

#### `db.admin()`

Returns an `Admin` helper bound to the same client.

```js picker
const admin = db.admin();

await admin.ping();
const status = await admin.serverStatus();
const databases = await admin.listDatabases();
```

Use `Admin` for server-level or cluster-level commands. Use `Db` for database-level commands.

```txt
Db     → selected database
Admin  → admin database / server-level commands
```

---

### Index management

RawMongo Db includes database-scoped index helpers that proxy to collection index commands by collection name.

#### `db.createIndex(collectionName, indexSpec, options)`

Creates one index.

```js picker
await db.createIndex('users', { email: 1 }, {
  unique: true,
});
```

#### `db.createIndexes(collectionName, indexSpecs, options)`

Creates multiple indexes.

```js picker
await db.createIndexes('orders', [
  {
    key: { user_id: 1, created_at: -1 },
    name: 'user_created_idx',
  },
  {
    key: { status: 1 },
    name: 'status_idx',
  },
]);
```

If an index spec has no `name`, RawMongo generates one from the key shape.

```js picker
await db.createIndexes('events', [
  { key: { type: 1, created_at: -1 } },
]);
```

#### `db.listIndexes(collectionName, options)`

Lists indexes for a collection.

```js picker
const indexes = await db.listIndexes('users');
```

#### `db.indexInformation(collectionName, options)`

Returns index information as a name-to-key-entry map.

```js picker
const info = await db.indexInformation('users');

console.log(info.email_1);
```

#### `db.dropIndex(collectionName, indexName, options)`

Drops a specific index.

```js picker
await db.dropIndex('users', 'email_1');
```

#### `db.dropIndexes(collectionName, options)`

Drops all indexes for a collection by delegating to `dropIndex(collectionName, '*')`.

```js picker
await db.dropIndexes('temporary_imports');
```

> [!WARNING]
> Dropping indexes can slow production workloads immediately. Use this only in migrations, maintenance windows, or controlled admin operations.

---

### Legacy user and authentication helpers

RawMongo Db includes compatibility helpers for database user operations.

#### `db.addUser(username, password, options)`

Creates a database user with roles.

```js picker
await db.addUser('reporter', process.env.REPORTER_PASSWORD, {
  roles: ['read'],
});
```

#### `db.removeUser(username, options)`

Drops a database user.

```js picker
await db.removeUser('reporter');
```

#### `db.authenticate()`

Authentication is connection-level in modern RawMongo usage. Credentials should be supplied through the connection string or provider configuration.

```js picker
await Mongo.connect('mongodb://user:pass@localhost:27017/app?authSource=admin');
```

Calling `db.authenticate()` throws because runtime database authentication is not supported by this method.

#### `db.logout()`

`logout()` is a compatibility no-op that returns `{ ok: 1 }`.

```js picker
await db.logout();
```

For real credential changes, close the client and reconnect with different credentials.

---

### Database-wide change streams

#### `db.watch(pipeline, options)`

Creates a `ChangeStream` scoped to the entire database.

```js picker
const stream = db.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('database change:', change);
});
```

With filtering:

```js picker
const stream = db.watch([
  {
    $match: {
      operationType: { $in: ['insert', 'update', 'delete'] },
    },
  },
]);
```

Async iteration:

```js picker
for await (const change of db.watch([], { fullDocument: 'updateLookup' })) {
  await handleDatabaseChange(change);
}
```

Production guidance:

- Keep pipelines selective.
- Close streams during shutdown.
- Use `resumeAfter` where appropriate.
- Treat stream errors as reconnect signals.
- Avoid heavy synchronous work inside change handlers.

---

### Database-level aggregation

#### `db.aggregate(pipeline, options)`

Runs a database-scoped aggregation cursor.

```js picker
const operations = await db.aggregate([
  { $currentOp: { allUsers: true } },
  { $match: { active: true } },
]).toArray();
```

Use cases:

- current operation monitoring
- diagnostic dashboards
- operational pipelines
- database-wide introspection commands supported by the server

The method returns an `AggregationCursor`, so cursor patterns work normally:

```js picker
for await (const op of db.aggregate([{ $currentOp: {} }]).batchSize(100)) {
  console.log(op);
}
```

---

### Shell compatibility helpers

RawMongo Db includes helpers that mirror common `mongosh` behavior.

#### `db.getMongo()`

Returns the current client.

```js picker
const client = db.getMongo();
```

#### `db.getName()`

Returns the current database name.

```js picker
console.log(db.getName());
```

#### `db.getCollection(name)`

Returns a collection by name.

```js picker
const users = db.getCollection('users');
```

Use it for reserved or unusual collection names:

```js picker
const profile = db.getCollection('system.profile');
const stats = db.getCollection('stats');
```

#### `db.getSiblingDB(name)`

Returns another database without mutating the current `Db` instance.

```js picker
const adminDb = db.getSiblingDB('admin');
await adminDb.runCommand({ ping: 1 });
```

#### `db.runCommand(command, options)`

Mongosh-compatible alias for `command()`.

```js picker
await db.runCommand({ collStats: 'users' });
```

---

### Views and collection metadata

#### `db.createView(name, source, pipeline, options)`

Creates a view from a source collection and aggregation pipeline.

```js picker
await db.createView('active_users', 'users', [
  { $match: { active: true } },
  { $project: { password: 0, api_tokens: 0 } },
]);
```

Use views for:

- reporting projections
- safer public read models
- dashboard-ready filtered datasets
- hiding sensitive fields
- standardizing common aggregation shapes

#### `db.getCollectionInfos(filter, options)`

Returns raw collection and view metadata from `listCollections`.

```js picker
const infos = await db.getCollectionInfos();
```

Filter by name:

```js picker
const usersInfo = await db.getCollectionInfos({ name: 'users' });
```

#### `db.getCollectionNames()`

Returns names of collections and views.

```js picker
const names = await db.getCollectionNames();
```

Production example:

```js picker
const names = await db.getCollectionNames();

if (!names.includes('users')) {
  await db.createCollection('users');
}
```

---

### Admin and profiling

#### `db.listCommands()`

Lists database commands available from the server.

```js picker
const commands = await db.listCommands();
```

Use it for diagnostics, compatibility checks, and tooling.

#### `db.getProfilingStatus()`

Returns current profiling status.

```js picker
const status = await db.getProfilingStatus();
```

#### `db.setProfilingLevel(level, options)`

Sets database profiling level.

```js picker
await db.setProfilingLevel(1, { slowms: 100 });
```

Common levels:

| Level | Meaning |
|---:|---|
| `0` | Off |
| `1` | Profile slow operations |
| `2` | Profile all operations |

Temporary slow-operation profiling:

```js picker
const previous = await db.getProfilingStatus();

try {
  await db.setProfilingLevel(1, { slowms: 100 });
  await runDiagnosticWorkload();
} finally {
  await db.setProfilingLevel(previous.was ?? 0, {
    slowms: previous.slowms,
  });
}
```

> [!WARNING]
> Profiling can add overhead and may expose sensitive query details. Use it intentionally and restrict access to operational users.

---

### Logging and diagnostics

#### `db.getLogComponents()`

Reads log verbosity configuration through an admin command.

```js picker
const logConfig = await db.getLogComponents();
```

#### `db.setLogLevel(level, component)`

Sets log verbosity for either all components or a named component.

```js picker
await db.setLogLevel(1);
await db.setLogLevel(2, 'query');
```

Reset or lower verbosity after troubleshooting:

```js picker
try {
  await db.setLogLevel(2, 'query');
  await reproduceIssue();
} finally {
  await db.setLogLevel(0, 'query');
}
```

These methods require suitable server permissions.

---

### Shell-only compatibility stubs

#### `db.printShardingStatus()`

This method warns that it is a shell-only pretty-printer. Use the config database for sharding inspection.

```js picker
const configDb = db.getSiblingDB('config');
const shards = await configDb.getCollection('shards').find({}).toArray();
```

#### `db.commandHelp(command)`

This method warns that it is a shell-only documentation helper.

```js picker
db.commandHelp('find'); // warning helper, not a command reference engine
```

---

### Production recipes

#### Database health endpoint

```js picker
export class HealthController {
  async database(req, res) {
    const db = Mongo.db('app');

    const [ping, stats, profiling] = await Promise.all([
      db.runCommand({ ping: 1 }),
      db.stats({ scale: 1024 * 1024 }),
      db.getProfilingStatus(),
    ]);

    return res.json({
      ok: ping.ok === 1,
      database: db.getName(),
      stats,
      profiling,
    });
  }
}
```

#### Collection inventory page

```js picker
export class DatabaseInventoryController {
  async index(req, res) {
    const db = Mongo.db('app');
    const infos = await db.getCollectionInfos();

    return res.render('admin.database.inventory', {
      database: db.getName(),
      collections: infos.map((info) => ({
        name: info.name,
        type: info.type,
        options: info.options || {},
      })),
    });
  }
}
```

#### Ensure required indexes during boot

```js picker
export async function ensureDatabaseIndexes() {
  const db = Mongo.db('app');

  await db.createIndexes('users', [
    { key: { email: 1 }, name: 'email_unique', unique: true },
    { key: { active: 1, created_at: -1 }, name: 'active_created_idx' },
  ]);

  await db.createIndexes('sessions', [
    { key: { expires_at: 1 }, name: 'expires_at_ttl', expireAfterSeconds: 0 },
  ]);
}
```

#### Safe database reset for local development

```js picker
export async function resetLocalDatabase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset production database.');
  }

  const db = Mongo.db('app');

  await db.dropDatabase();
  await db.createCollection('users');
  await db.createCollection('audit_logs');
}
```

#### Database-wide audit stream

```js picker
export async function startDatabaseAuditStream(events) {
  const db = Mongo.db('app');

  const stream = db.watch([
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
      },
    },
  ], {
    fullDocument: 'updateLookup',
  });

  stream.on('change', (change) => {
    events.dispatch('database:changed', change);
  });

  stream.on('error', (error) => {
    events.dispatch('database:change-stream-error', error);
  });

  return () => stream.close();
}
```

#### Create a reporting view

```js picker
await db.createView('monthly_revenue', 'orders', [
  { $match: { status: 'paid' } },
  {
    $group: {
      _id: {
        year: { $year: '$created_at' },
        month: { $month: '$created_at' },
        currency: '$currency',
      },
      total: { $sum: '$amount' },
      count: { $sum: 1 },
    },
  },
  { $sort: { '_id.year': -1, '_id.month': -1 } },
]);
```

#### Operational command wrapper

```js picker
export async function getDatabaseDiagnostics(dbName = 'app') {
  const db = Mongo.db(dbName);

  return {
    name: db.getName(),
    stats: await db.stats({ scale: 1024 * 1024 }),
    collections: await db.getCollectionNames(),
    profiling: await db.getProfilingStatus(),
  };
}
```

---

### Security guidance

#### Use least privilege

Normal web application users typically do not need privileges to run profiling, log configuration, user management, or admin commands.

Prefer separate credentials for:

- application read/write
- migrations
- diagnostics
- admin dashboards
- local development

#### Protect destructive operations

Operations such as `dropDatabase()`, `dropCollection()`, `dropIndexes()`, and `removeUser()` should be behind explicit environment flags, trusted admin controls, or migration-only workflows.

```js picker
function assertMaintenanceMode() {
  if (process.env.MAINTENANCE_MODE !== 'true') {
    throw new Error('Maintenance mode is required for this operation.');
  }
}

assertMaintenanceMode();
await db.dropCollection('old_events');
```

#### Avoid exposing raw commands to users

Do not pass request bodies directly into `db.command()`.

Unsafe:

```js picker
await db.command(req.body);
```

Safer:

```js picker
await db.command({ collStats: String(req.params.collection) });
```

Validate command names, collection names, and arguments before execution.

---

### Performance guidance

#### Prefer collection-level APIs for document workloads

Use `Collection` for document CRUD:

```js picker
await db.users.find({ active: true }).toArray();
```

Use `Db` for database-level operations:

```js picker
await db.getCollectionNames();
await db.stats();
```

#### Keep database-wide change streams selective

Database-wide streams can observe many collections. Filter early:

```js picker
const stream = db.watch([
  {
    $match: {
      'ns.coll': { $in: ['users', 'orders', 'payments'] },
      operationType: { $in: ['insert', 'update'] },
    },
  },
]);
```

#### Be careful with profiling

Profiling is useful for troubleshooting, but it can increase overhead and store operational details.

Use it temporarily:

```js picker
await db.setProfilingLevel(1, { slowms: 250 });
```

Then turn it off:

```js picker
await db.setProfilingLevel(0);
```

#### Prefer metadata helpers over full scans

Use database metadata helpers when you only need names or collection info:

```js picker
const names = await db.getCollectionNames();
const infos = await db.getCollectionInfos();
```

Do not scan collections just to discover whether they exist.

---

### Error handling

Database operations may fail due to permissions, missing collections, invalid commands, server topology, network state, or unsupported server features.

Use explicit try/catch for operational commands:

```js picker
try {
  const status = await db.getProfilingStatus();
  return res.json({ status });
} catch (error) {
  return res.status(403).json({
    error: 'Database profiling status is unavailable for this credential.',
    message: error.message,
  });
}
```

For destructive operations, fail closed:

```js picker
try {
  assertMaintenanceMode();
  await db.dropCollection('old_events');
} catch (error) {
  logger.error('Failed to drop collection', { error });
  throw error;
}
```

---

### Compatibility notes

#### `Mongo.db()` vs `Mongo.rawDb()`

`Mongo.db()` returns a shell-style proxy around `Db`.

```js picker
const db = Mongo.db('app');
await db.users.find({}).toArray();
```

`Mongo.rawDb()` returns the unproxied `Db`.

```js picker
const db = Mongo.rawDb('app');
await db.collection('users').find({}).toArray();
```

#### Real methods win over dynamic collection names

With shell-style access, real database methods are resolved first.

```js picker
await db.stats(); // database stats
```

Use `getCollection()` for collection name collisions:

```js picker
await db.getCollection('stats').find({}).toArray();
```

#### Runtime `authenticate()` is unsupported

RawMongo performs authentication during connection setup. Use connection strings and provider configuration.

```js picker
await Mongo.connect('mongodb://user:pass@localhost:27017/app?authSource=admin');
```

#### Some methods require server support or elevated permissions

The following may depend on server version, topology, or user roles:

- `watch()`
- `aggregate()` with diagnostic stages
- `getProfilingStatus()`
- `setProfilingLevel()`
- `getLogComponents()`
- `setLogLevel()`
- `addUser()`
- `removeUser()`
- `admin()` operations

---

### API reference

#### Identity

```txt
db.client
db.databaseName
db.options
db.readPreference
db.readConcern
db.writeConcern
```

#### Collections

```txt
db.collection(name, options)
db.getCollection(name)
db.createCollection(name, options)
db.dropCollection(name)
db.renameCollection(fromCollection, toCollection, options)
db.collections(options)
db.getCollectionInfos(filter, options)
db.getCollectionNames()
```

#### Database lifecycle

```txt
db.dropDatabase()
db.stats(options)
```

#### Commands

```txt
db.command(command, options)
db.runCommand(command, options)
db.executeDbAdminCommand(command, options)
db.admin()
```

#### Indexes

```txt
db.createIndex(collectionName, indexSpec, options)
db.createIndexes(collectionName, indexSpecs, options)
db.dropIndex(collectionName, indexName, options)
db.dropIndexes(collectionName, options)
db.listIndexes(collectionName, options)
db.indexInformation(collectionName, options)
```

#### Change streams and aggregation

```txt
db.watch(pipeline, options)
db.aggregate(pipeline, options)
```

#### Shell compatibility

```txt
db.getMongo()
db.getName()
db.getCollection(name)
db.getSiblingDB(name)
db.runCommand(command, options)
```

#### Views

```txt
db.createView(name, source, pipeline, options)
```

#### Profiling and diagnostics

```txt
db.listCommands()
db.getProfilingStatus()
db.setProfilingLevel(level, options)
db.getLogComponents()
db.setLogLevel(level, component)
```

#### Legacy user helpers

```txt
db.addUser(username, password, options)
db.removeUser(username, options)
db.authenticate()
db.logout()
```

#### Shell-only helpers

```txt
db.printShardingStatus()
db.commandHelp(command)
```

---

### Recommended usage by scenario

| Scenario | Recommended API |
|---|---|
| Normal document reads/writes | `db.collection('users')` or `db.users` |
| Collection names with dots/dashes/collisions | `db.getCollection(name)` |
| Create/drop/rename collections | `db.createCollection()`, `db.dropCollection()`, `db.renameCollection()` |
| Database stats | `db.stats()` |
| Raw database command | `db.command()` or `db.runCommand()` |
| Server status or database list | `db.admin()` |
| Database-wide real-time changes | `db.watch()` |
| Reporting views | `db.createView()` |
| Index setup by collection name | `db.createIndexes()` |
| Slow query troubleshooting | `db.getProfilingStatus()`, `db.setProfilingLevel()` |
| Log verbosity troubleshooting | `db.getLogComponents()`, `db.setLogLevel()` |
| Exact native-driver-style object access | `Mongo.rawDb(name)` or `Mongo.client().db(name)` |
| Shell-like app code | `Mongo.db(name)` |

---

### Related documentation

- [RawMongo Overview](/docs/1.x/rawmongo)
- [RawMongo Collection](/docs/1.x/rawmongo/collection)
- [RawMongo Cursor](/docs/1.x/rawmongo/cursor)
- [RawMongo ChangeStream](/docs/1.x/rawmongo/change-stream)
- [RawMongo Admin](/docs/1.x/rawmongo/admin)
- [RawMongo QueryBuilder](/docs/1.x/rawmongo/builder)
