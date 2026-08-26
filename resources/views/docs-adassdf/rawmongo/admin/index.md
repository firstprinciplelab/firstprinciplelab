---
title: Admin
description:  server diagnostics, health checks, operational commands, and enterprise database visibility for RawNode.
section: rawmongo-admin
docPath: rawmongo/admin
category: RawMongo Admin 
# tags: ['rawmongo', 'admin', 'core philosophy']
---



> Enterprise-grade MongoDB administration for RawNode: health checks, server diagnostics, replica-set visibility, database inventory, validation, and raw administrative command access through a clean async API.

RawMongo Admin is the operational command layer for RawMongo. It gives applications, CLI commands, monitoring tools, migrations, and internal dashboards a direct way to inspect MongoDB server health, query server metadata, list databases, check replica-set state, validate collections, and run administrative commands without leaving the RawNode ecosystem.

Canonical docs route:

```txt picker
http://localhost:3000/docs/1.x/rawmongo/admin
```

### What RawMongo Admin Is

RawMongo Admin is a **server-level administrative helper** built on top of RawMongo’s `Db` and `MongoClient` command pipeline.

It is designed for production use cases where your application needs to answer questions like:

- Is MongoDB reachable?
- What version/build is the server running?
- What databases exist on this deployment?
- What is the current server status snapshot?
- Is this deployment part of a replica set?
- Is a specific collection structurally valid?
- Can I run a low-level admin command when MongoDB exposes a command that RawMongo does not yet wrap?

The primary entrypoint is:

```js picker
const admin = Mongo.admin();
```

Then use the helper:

```js picker
await admin.ping();
await admin.buildInfo();
await admin.serverStatus();
await admin.listDatabases();
await admin.replSetGetStatus();
```

### Why It Matters

Database administration should not be separated from application architecture. In production systems, health checks, deployment diagnostics, audit tooling, migrations, and operational dashboards all need safe, predictable access to server-level data.

RawMongo Admin gives RawNode applications that access without adding another dependency, another driver, or another operational abstraction.

It is built around five principles:

| Principle | Meaning |
|---|---|
| **Operational clarity** | Expose the commands teams actually use for health, status, inventory, topology, and validation. |
| **Native mental model** | Keep the same idea developers know from MongoDB: commands are executed against a database context. |
| **Async-first execution** | Every admin method is promise-based and uses RawMongo’s command pipeline. |
| **No dependency inflation** | Admin tooling stays inside RawMongo and RawNode primitives. |
| **Escape-hatch friendly** | Use `admin.command(...)` when the server supports a command that does not need a dedicated wrapper yet. |

### Quick Start

```js picker
import { Mongo } from '#rawmongo';

await Mongo.connect(process.env.MONGO_URI, {
  dbName: 'app',
  maxPoolSize: 20,
});

const admin = Mongo.admin();

const ping = await admin.ping();
const build = await admin.buildInfo();
const status = await admin.serverStatus();
const databases = await admin.listDatabases();

console.log({ ping, build, status, databases });
```

Inside a RawNode application, the provider can expose the admin helper through the container:

```js picker
const admin = app.resolve('mongo.admin');

await admin.ping();
```

You can also access Admin from a database instance:

```js picker
const db = Mongo.rawDb('app');
const admin = db.admin();

await admin.serverStatus();
```

### The Core API At A Glance

```js picker theme="darcula"
admin.command(command, options)
admin.ping(options)
admin.buildInfo(options)
admin.serverStatus(options)
admin.listDatabases(options)
admin.replSetGetStatus(options)
admin.validateCollection(collectionName, options)
```

#### One-Minute Example

```js picker
const admin = Mongo.admin();

const [ping, build, status, databases] = await Promise.all([
  admin.ping(),
  admin.buildInfo(),
  admin.serverStatus(),
  admin.listDatabases(),
]);

return {
  ok: ping.ok === 1,
  version: build.version,
  uptime: status.uptime,
  databaseCount: databases.databases?.length ?? 0,
};
```

### Strongest Selling Points

#### 1. Health checks are first-class

RawMongo Admin makes readiness and liveness checks simple:

```js picker
export async function mongoHealth() {
  const admin = Mongo.admin();
  const result = await admin.ping();

  return {
    ok: result.ok === 1,
    service: 'mongodb',
  };
}
```

A RawNode route can expose that cleanly:

```js picker
Router.get('/health/mongo', async (req, res) => {
  try {
    const ping = await Mongo.admin().ping();

    return res.json({
      ok: ping.ok === 1,
      database: 'mongo',
    });
  } catch (error) {
    return res.status(503).json({
      ok: false,
      database: 'mongo',
      message: error.message,
    });
  }
});
```

#### 2. Server diagnostics are one call away

```js picker
const status = await Mongo.admin().serverStatus();
```

Use this for internal dashboards, maintenance tools, support diagnostics, and deployment audits.

#### 3. Build/version discovery is built in

```js picker
const build = await Mongo.admin().buildInfo();

console.log(build.version);
```

This is useful during deployments, compatibility checks, and environment validation.

#### 4. Database inventory is simple

```js picker
const result = await Mongo.admin().listDatabases();

const names = result.databases.map((db) => db.name);
```

This is useful for multi-tenant systems, internal admin panels, test-environment cleanup, and infrastructure reporting.

#### 5. Replica set visibility is available

```js picker
const repl = await Mongo.admin().replSetGetStatus();
```

This command is topology-dependent. It is useful in deployments where MongoDB runs as a replica set and your application needs diagnostics for failover, primary/secondary state, or operational support.

#### 6. Collection validation is supported

```js picker
const validation = await Mongo.admin().validateCollection('users', {
  full: true,
});
```

RawMongo Admin intentionally runs collection validation against the **parent database context**, not the `admin` database, because collection validation is normally database-scoped.

#### 7. Raw admin command access remains open

```js picker
const result = await Mongo.admin().command({
  getParameter: 1,
  logComponentVerbosity: 1,
});
```

This keeps RawMongo future-proof. If MongoDB exposes a server command that RawMongo has not wrapped yet, you can still run it through `admin.command(...)`.

### Admin vs Db Diagnostics

RawMongo separates **server-level administration** from **database-level diagnostics**.

Use Admin for server/admin commands:

```js picker
await Mongo.admin().ping();
await Mongo.admin().serverStatus();
await Mongo.admin().listDatabases();
```

Use `Db` helpers for database-scoped commands:

```js picker
const db = Mongo.db('app');

await db.stats();
await db.listCommands();
await db.getProfilingStatus();
await db.setProfilingLevel(1, { slowms: 100 });
await db.getCollectionNames();
await db.getCollectionInfos();
```

Use raw command access when you need exact control:

```js picker
await Mongo.command({ dbStats: 1 }, { dbName: 'app' });
await Mongo.admin().command({ serverStatus: 1 });
```

### Common Access Patterns

#### From the Mongo facade

```js picker
const admin = Mongo.admin();
```

#### From a raw database handle

```js picker
const db = Mongo.rawDb('app');
const admin = db.admin();
```

#### From the RawNode container

```js picker
const admin = app.resolve('mongo.admin');
```

#### Through direct facade helpers

```js picker
await Mongo.ping();
await Mongo.serverStatus();
await Mongo.listDatabases();
```

### Production Use Cases

#### Readiness probes

```js picker
export async function readiness() {
  try {
    const result = await Mongo.admin().ping();
    return result.ok === 1;
  } catch {
    return false;
  }
}
```

#### Deployment verification

```js picker
export async function verifyMongoDeployment() {
  const admin = Mongo.admin();
  const build = await admin.buildInfo();
  const ping = await admin.ping();

  return {
    reachable: ping.ok === 1,
    version: build.version,
    gitVersion: build.gitVersion,
  };
}
```

#### Operations dashboard snapshot

```js picker
export async function mongoOpsSnapshot() {
  const admin = Mongo.admin();

  const [status, databases] = await Promise.all([
    admin.serverStatus(),
    admin.listDatabases(),
  ]);

  return {
    uptime: status.uptime,
    connections: status.connections,
    memory: status.mem,
    network: status.network,
    databaseCount: databases.databases?.length ?? 0,
  };
}
```

#### Replica set diagnostics

```js picker
export async function replicaSetSummary() {
  try {
    const status = await Mongo.admin().replSetGetStatus();

    return {
      ok: status.ok === 1,
      set: status.set,
      members: status.members?.map((member) => ({
        name: member.name,
        state: member.stateStr,
        health: member.health,
      })) ?? [],
    };
  } catch (error) {
    return {
      ok: false,
      message: 'Replica set status is unavailable for this deployment or user.',
      error: error.message,
    };
  }
}
```

#### Collection validation

```js picker
const result = await Mongo.admin().validateCollection('orders', {
  full: true,
});

if (result.ok !== 1) {
  throw new Error('orders collection validation failed');
}
```

### Security Model

RawMongo Admin does not bypass MongoDB security. Your MongoDB user still needs the permissions required by each command.

Production recommendations:

- Use least-privilege MongoDB users.
- Keep admin routes internal or protected by strong authentication and authorization.
- Avoid exposing raw `serverStatus()` output publicly.
- Never expose full `listDatabases()` results to untrusted clients.
- Use `ping()` for public health checks and reserve detailed diagnostics for internal systems.
- Attach `comment` fields where supported by the command to improve auditability.

Example protected route:

```js picker
Router.get('/admin/mongo/status', ['auth', 'can:view-system-diagnostics'], async (req, res) => {
  const status = await Mongo.admin().serverStatus();

  return res.json({
    ok: status.ok === 1,
    uptime: status.uptime,
    connections: status.connections,
  });
});
```

### Operational Guidance

RawMongo Admin is powerful. In production, use it intentionally.

| Operation | Recommended usage |
|---|---|
| `ping()` | Safe for frequent liveness/readiness checks. |
| `buildInfo()` | Useful at startup, deploy time, and diagnostics. |
| `serverStatus()` | Useful for internal dashboards; avoid excessive polling. |
| `listDatabases()` | Use for internal tools and multi-tenant inventory. |
| `replSetGetStatus()` | Use when deployment topology supports replica sets. |
| `validateCollection()` | Use during maintenance windows, CI validation, or targeted diagnostics. |
| `command()` | Use for advanced cases; validate commands and permissions carefully. |

### Enterprise Positioning

RawMongo Admin is designed for teams that need more than CRUD.

It helps RawNode applications become operationally mature by supporting:

- health endpoints,
- deployment diagnostics,
- runtime observability,
- infrastructure audits,
- multi-tenant database inventory,
- collection validation,
- replica-set checks,
- low-level command escape hatches,
- admin dashboards,
- internal support tooling,
- and safe RawNode-native database administration.

### Summary

RawMongo Admin gives RawNode a clean operational interface for MongoDB.

It is not a replacement for a full database operations platform, and it does not bypass MongoDB permissions. It is the application-facing admin layer that lets you build health checks, diagnostics, validation tools, deployment checks, and internal admin workflows using the same RawMongo driver and RawNode architecture your application already uses.

Next: read the Main Features page for the full API breakdown, recipes, patterns, and production checklist.
