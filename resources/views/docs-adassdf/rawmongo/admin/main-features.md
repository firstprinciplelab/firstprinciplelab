---
title: Main Features
description:  command access, health checks, server diagnostics, database listing, replica-set status, collection validation, RawNode integration, security, and production recipes.
# version: 1.x
category: RawMongo
# slug: rawmongo/admin/features
# order: 2
---


RawMongo Admin is the administrative command layer for RawMongo. It exposes production-ready helpers for server health, server metadata, database inventory, replica-set visibility, collection validation, and raw command execution.

Use it when your application needs operational answers from MongoDB:

```js picker
const admin = Mongo.admin();

await admin.ping();
await admin.serverStatus();
await admin.listDatabases();
```

### Feature Map

| Feature | API | Purpose |
|---|---|---|
| Raw admin command gateway | `admin.command(command, options)` | Execute server-level commands against the `admin` database. |
| Health check | `admin.ping(options)` | Check whether the server is reachable. |
| Build information | `admin.buildInfo(options)` | Inspect server version/build metadata. |
| Server status | `admin.serverStatus(options)` | Get a server diagnostics snapshot. |
| Database inventory | `admin.listDatabases(options)` | List databases visible to the authenticated user. |
| Replica-set status | `admin.replSetGetStatus(options)` | Inspect replica-set topology when supported. |
| Collection validation | `admin.validateCollection(name, options)` | Validate collection structures against the parent database. |
| Facade access | `Mongo.admin()` | Resolve Admin through the RawMongo facade. |
| RawNode container access | `app.resolve('mongo.admin')` | Resolve Admin from the framework container. |
| Db companion diagnostics | `db.stats()`, `db.listCommands()`, profiler/log helpers | Database-scoped diagnostics that complement Admin. |

### 1. Accessing Admin

#### Through the Mongo facade

```js picker
import { Mongo } from '#rawmongo';

const admin = Mongo.admin();

await admin.ping();
```

#### Through a raw database instance

```js picker
const db = Mongo.rawDb('app');
const admin = db.admin();

await admin.serverStatus();
```

#### Through the RawNode container

```js picker
const admin = app.resolve('mongo.admin');

await admin.listDatabases();
```

#### Through facade shortcuts

```js picker
await Mongo.ping();
await Mongo.serverStatus();
await Mongo.listDatabases();
```

### 2. `admin.command(command, options)`

`admin.command()` is the low-level command gateway. It executes the given command against the `admin` database.

```js picker
const admin = Mongo.admin();

const result = await admin.command({ ping: 1 });
```

Use it when:

- MongoDB supports a command that RawMongo does not wrap yet,
- you need exact command-document control,
- you are building internal operations tools,
- you need to inspect deployment-specific features,
- or you are implementing a one-off diagnostic.

Example:

```js picker
const verbosity = await Mongo.admin().command({
  getParameter: 1,
  logComponentVerbosity: 1,
});
```

Production guidance:

- Validate command documents before accepting user input.
- Never expose `admin.command()` directly to public clients.
- Use least-privilege MongoDB users.
- Prefer wrapped helpers when they exist.

### 3. `admin.ping(options)`

`ping()` checks whether MongoDB is reachable and accepting commands.

```js picker
const result = await Mongo.admin().ping();

if (result.ok !== 1) {
  throw new Error('MongoDB is not reachable');
}
```

#### Health endpoint

```js picker
Router.get('/health/mongo', async (req, res) => {
  try {
    const ping = await Mongo.admin().ping();

    return res.json({
      ok: ping.ok === 1,
      service: 'mongodb',
    });
  } catch (error) {
    return res.status(503).json({
      ok: false,
      service: 'mongodb',
      message: error.message,
    });
  }
});
```

#### Readiness helper

```js picker
export async function isMongoReady() {
  try {
    const result = await Mongo.admin().ping();
    return result.ok === 1;
  } catch {
    return false;
  }
}
```

Recommended use:

- frequent health checks,
- deployment readiness checks,
- load balancer probes,
- container orchestration probes,
- worker startup verification.

### 4. `admin.buildInfo(options)`

`buildInfo()` returns server build metadata.

```js picker
const build = await Mongo.admin().buildInfo();

console.log(build.version);
```

Use it for:

- deployment audits,
- server-version checks,
- compatibility reporting,
- startup diagnostics,
- support bundles,
- environment verification.

Example startup check:

```js picker
export async function assertMongoBuild() {
  const build = await Mongo.admin().buildInfo();

  return {
    version: build.version,
    gitVersion: build.gitVersion,
    allocator: build.allocator,
    javascriptEngine: build.javascriptEngine,
  };
}
```

### 5. `admin.serverStatus(options)`

`serverStatus()` returns a diagnostics snapshot from MongoDB.

```js picker
const status = await Mongo.admin().serverStatus();

console.log(status.uptime);
console.log(status.connections);
```

Use it for:

- internal dashboards,
- operational snapshots,
- connection visibility,
- performance debugging,
- memory/network diagnostics,
- support tooling.

#### Safe status projection

`serverStatus()` can return a large object. For public or semi-public endpoints, project only what you need.

```js picker
export async function publicMongoStatus() {
  const status = await Mongo.admin().serverStatus();

  return {
    ok: status.ok === 1,
    uptime: status.uptime,
    connections: status.connections,
  };
}
```

#### Internal operations snapshot

```js picker
export async function mongoServerSnapshot() {
  const status = await Mongo.admin().serverStatus();

  return {
    uptime: status.uptime,
    host: status.host,
    version: status.version,
    process: status.process,
    pid: status.pid,
    connections: status.connections,
    network: status.network,
    opcounters: status.opcounters,
    mem: status.mem,
  };
}
```

Production guidance:

- Keep detailed status endpoints internal.
- Avoid high-frequency polling unless you need it.
- Prefer extracting a smaller subset for API responses.
- Treat server status as sensitive operational data.

### 6. `admin.listDatabases(options)`

`listDatabases()` returns databases visible to the authenticated MongoDB user.

```js picker
const result = await Mongo.admin().listDatabases();

const names = result.databases.map((database) => database.name);
```

Use it for:

- multi-tenant inventory,
- internal admin panels,
- staging cleanup tools,
- migration/reporting scripts,
- deployment verification.

Example:

```js picker
export async function listDatabaseNames() {
  const result = await Mongo.admin().listDatabases();

  return (result.databases || []).map((db) => ({
    name: db.name,
    sizeOnDisk: db.sizeOnDisk,
    empty: db.empty,
  }));
}
```

Security guidance:

- Do not expose database names to untrusted users.
- Use a privileged account only in internal tools.
- For application traffic, prefer limited database users.

### 7. `admin.replSetGetStatus(options)`

`replSetGetStatus()` returns replica-set state when the deployment supports it and the user has permission.

```js picker
const status = await Mongo.admin().replSetGetStatus();
```

Example summary:

```js picker
export async function replicaSetStatus() {
  const status = await Mongo.admin().replSetGetStatus();

  return {
    ok: status.ok === 1,
    set: status.set,
    date: status.date,
    members: status.members?.map((member) => ({
      name: member.name,
      state: member.stateStr,
      health: member.health,
      uptime: member.uptime,
    })) ?? [],
  };
}
```

Handle unsupported topologies safely:

```js picker
export async function safeReplicaSetStatus() {
  try {
    return await replicaSetStatus();
  } catch (error) {
    return {
      ok: false,
      message: 'Replica-set status is unavailable for this deployment or user.',
      error: error.message,
    };
  }
}
```

Recommended use:

- internal diagnostics,
- failover support,
- deployment validation,
- topology-aware maintenance tooling.

### 8. `admin.validateCollection(collectionName, options)`

`validateCollection()` validates a collection’s data structures.

```js picker
const result = await Mongo.admin().validateCollection('users', {
  full: true,
});
```

Important behavior:

> RawMongo Admin executes `validateCollection()` against the **parent database name**, not forcibly against the `admin` database.

This matters because collection validation is normally database-scoped.

Example:

```js picker
const db = Mongo.rawDb('app');
const admin = db.admin();

const validation = await admin.validateCollection('orders', {
  full: true,
});

if (validation.ok !== 1) {
  throw new Error('orders collection validation failed');
}
```

Recommended use:

- maintenance scripts,
- CI database validation,
- post-migration verification,
- targeted production diagnostics,
- data-integrity audits.

Production guidance:

- Do not run full validation continuously on hot production paths.
- Run expensive validation during maintenance windows when possible.
- Use targeted validation for specific collections after migrations or incidents.

### 9. Facade-Level Admin Helpers

The `Mongo` facade exposes admin convenience helpers:

```js picker
await Mongo.ping();
await Mongo.serverStatus();
await Mongo.listDatabases();
```

These are useful for concise service code:

```js picker
export async function mongoSummary() {
  const [ping, status, databases] = await Promise.all([
    Mongo.ping(),
    Mongo.serverStatus(),
    Mongo.listDatabases(),
  ]);

  return {
    ok: ping.ok === 1,
    uptime: status.uptime,
    databaseCount: databases.databases?.length ?? 0,
  };
}
```

### 10. Database-Level Companion Diagnostics

RawMongo Admin handles server-level administration. The `Db` class provides database-scoped diagnostics and shell-style helpers that complement Admin.

```js picker
const db = Mongo.db('app');

await db.stats();
await db.listCommands();
await db.getProfilingStatus();
await db.setProfilingLevel(1, { slowms: 100 });
await db.getLogComponents();
await db.setLogLevel(1);
await db.getCollectionInfos();
await db.getCollectionNames();
```

#### Database stats

```js picker
const stats = await Mongo.db('app').stats();
```

#### Available commands

```js picker
const commands = await Mongo.db('app').listCommands();
```

#### Profiling status

```js picker
const profiling = await Mongo.db('app').getProfilingStatus();
```

#### Enable slow-operation profiling

```js picker
await Mongo.db('app').setProfilingLevel(1, {
  slowms: 100,
});
```

#### Log verbosity

```js picker
const current = await Mongo.db('app').getLogComponents();

await Mongo.db('app').setLogLevel(1);
await Mongo.db('app').setLogLevel(2, 'query');
```

Use these carefully. Profiling and log changes can affect production observability, storage, and noise levels.

### 11. RawNode Framework Integration

RawMongo Admin works naturally inside RawNode providers, controllers, commands, and services.

#### Service example

```js picker
export class MongoDiagnosticsService {
  constructor(app) {
    this.admin = app.resolve('mongo.admin');
  }

  async health() {
    const result = await this.admin.ping();

    return {
      ok: result.ok === 1,
      service: 'mongodb',
    };
  }

  async status() {
    const status = await this.admin.serverStatus();

    return {
      uptime: status.uptime,
      connections: status.connections,
      network: status.network,
    };
  }
}
```

#### Controller example

```js picker
export class MongoAdminController {
  async health(req, res) {
    const ping = await Mongo.admin().ping();

    return res.json({
      ok: ping.ok === 1,
    });
  }

  async status(req, res) {
    const status = await Mongo.admin().serverStatus();

    return res.json({
      ok: status.ok === 1,
      uptime: status.uptime,
      connections: status.connections,
    });
  }
}
```

#### CLI command example

```js picker
export default class MongoStatusCommand {
  signature = 'mongo:status';
  description = 'Show MongoDB server status.';

  async handle() {
    const admin = Mongo.admin();
    const build = await admin.buildInfo();
    const ping = await admin.ping();

    console.log('MongoDB reachable:', ping.ok === 1);
    console.log('MongoDB version:', build.version);
  }
}
```

### 12. Production Recipes

#### Health check with timeout guard

RawMongo Admin methods are async. For application health endpoints, you may wrap them with a timeout policy.

```js picker
function withTimeout(promise, ms, label = 'operation') {
  let timer;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function mongoHealthCheck() {
  try {
    const ping = await withTimeout(Mongo.admin().ping(), 1000, 'Mongo ping');

    return {
      ok: ping.ok === 1,
      status: 'healthy',
    };
  } catch (error) {
    return {
      ok: false,
      status: 'unhealthy',
      message: error.message,
    };
  }
}
```

#### Startup diagnostics

```js picker
export async function logMongoStartup(logger = console) {
  const admin = Mongo.admin();

  const [ping, build] = await Promise.all([
    admin.ping(),
    admin.buildInfo(),
  ]);

  logger.info('[mongo] connected', {
    ok: ping.ok === 1,
    version: build.version,
  });
}
```

#### Internal admin dashboard payload

```js picker
export async function dashboardPayload() {
  const admin = Mongo.admin();

  const [build, status, databases] = await Promise.all([
    admin.buildInfo(),
    admin.serverStatus(),
    admin.listDatabases(),
  ]);

  return {
    server: {
      version: build.version,
      uptime: status.uptime,
      process: status.process,
    },
    connections: status.connections,
    network: status.network,
    databases: databases.databases?.map((db) => ({
      name: db.name,
      sizeOnDisk: db.sizeOnDisk,
      empty: db.empty,
    })) ?? [],
  };
}
```

#### Validate critical collections after migration

```js picker
export async function validateCriticalCollections() {
  const admin = Mongo.admin();

  const collections = ['users', 'orders', 'payments'];
  const results = [];

  for (const name of collections) {
    const result = await admin.validateCollection(name, { full: true });
    results.push({ name, ok: result.ok === 1, result });
  }

  const failed = results.filter((entry) => !entry.ok);
  if (failed.length) {
    throw new Error(`Collection validation failed: ${failed.map((x) => x.name).join(', ')}`);
  }

  return results;
}
```

### 13. Security and Authorization

Admin commands should be treated as privileged operations.

#### Protect admin routes

```js picker
Router.group({ middleware: ['auth', 'can:view-system-diagnostics'] }, () => {
  Router.get('/admin/mongo/health', [MongoAdminController, 'health']);
  Router.get('/admin/mongo/status', [MongoAdminController, 'status']);
});
```

#### Use least privilege

Use different MongoDB users for different concerns:

| User type | Recommended capability |
|---|---|
| Application user | CRUD and indexes needed by the app. |
| Migration user | Collection/index lifecycle commands. |
| Diagnostics user | Read-only server/database status commands. |
| Admin user | Restricted to internal operations only. |

#### Avoid raw command exposure

Do not implement this:

```js picker
// Avoid this pattern.
Router.post('/admin/mongo/command', async (req, res) => {
  const result = await Mongo.admin().command(req.body);
  return res.json(result);
});
```

Instead, whitelist commands:

```js picker
const ALLOWED = new Set(['ping', 'serverStatus', 'buildInfo']);

Router.post('/admin/mongo/command', async (req, res) => {
  const name = req.body?.command;

  if (!ALLOWED.has(name)) {
    return res.status(403).json({ error: 'Command not allowed' });
  }

  const result = await Mongo.admin().command({ [name]: 1 });
  return res.json(result);
});
```

### 14. Error Handling

Admin commands can fail because of:

- missing permissions,
- unsupported topology,
- server version differences,
- invalid command documents,
- unavailable network connections,
- deployment-specific feature restrictions.

Handle errors explicitly:

```js picker
try {
  const status = await Mongo.admin().replSetGetStatus();
  console.log(status);
} catch (error) {
  console.warn('[mongo] replica-set status unavailable', {
    message: error.message,
  });
}
```

### 15. Operational Checklist

Use this checklist before exposing RawMongo Admin in production.

| Check | Recommendation |
|---|---|
| Health endpoint | Use `ping()` and return minimal output. |
| Internal diagnostics | Protect with authentication and authorization. |
| Raw commands | Whitelist commands; never pass untrusted command objects directly. |
| Database list | Keep internal only. |
| Server status | Project only safe fields for API responses. |
| Replica-set status | Handle unsupported topology errors. |
| Collection validation | Run manually, in CI, or during maintenance windows. |
| Logging/profiling changes | Restrict to trusted operators. |
| Secrets | Never log connection strings or credentials. |
| Permissions | Use least-privilege database users. |

### 16. API Reference

#### `Admin`

```txt
new Admin(db)
admin.command(command, options)
admin.buildInfo(options)
admin.serverStatus(options)
admin.ping(options)
admin.listDatabases(options)
admin.replSetGetStatus(options)
admin.validateCollection(collectionName, options)
```

#### `Mongo` facade helpers related to Admin

```txt
Mongo.admin(options)
Mongo.command(command, options)
Mongo.runCommand(command, options)
Mongo.ping(options)
Mongo.serverStatus(options)
Mongo.listDatabases(options)
```

#### `Db` companion diagnostics

```txt
db.admin()
db.command(command, options)
db.runCommand(command, options)
db.stats(options)
db.listCommands()
db.getProfilingStatus()
db.setProfilingLevel(level, options)
db.getLogComponents()
db.setLogLevel(level, component)
db.getCollectionInfos(filter, options)
db.getCollectionNames()
```

### Summary

RawMongo Admin gives RawNode applications a clear, async, framework-native administrative interface for MongoDB.

It is small by design, but powerful where it matters:

- `ping()` for health,
- `buildInfo()` for version/build visibility,
- `serverStatus()` for operational diagnostics,
- `listDatabases()` for database inventory,
- `replSetGetStatus()` for topology checks,
- `validateCollection()` for data-structure validation,
- and `command()` as the raw admin escape hatch.

Use it to build health checks, dashboards, CLI diagnostics, deployment verification, maintenance scripts, and enterprise-grade RawNode operational tooling.
