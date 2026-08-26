---
title: Type Surface
description: CHAPTER 18 — Type Surface, Editor Contracts & Documentation Stubs
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/type-surface
category: Type Surface
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Purpose of This Chapter**

RawMongo’s `driver/admin.js` is plain JavaScript, not TypeScript. The source does not ship a dedicated `AdminOptions` type, typed result classes, or method-specific result interfaces. Still, teams often want editor hints, generated API docs, or internal `.d.ts` files for production apps. This chapter defines a **source-faithful type surface** that can be used for those purposes without inventing runtime behavior.

The key rule is simple: type declarations must stay as thin as the implementation. `Admin` stores a `Db` reference, `command()` executes against `'admin'`, fixed wrappers call `command()` with fixed command documents, and `validateCollection()` is the one db-scoped exception that merges `...options` into the command body before calling `executeCommand(this.db.databaseName, ...)`.

> **Warning**
> The type sketches in this chapter are documentation aids. They are not runtime source files unless your project chooses to add them.

---

### **2. What the Runtime Actually Proves**

`Admin` is publicly re-exported from the package root, so it is reasonable to document it as a public class rather than a private implementation detail.

The runtime proves these shape facts:

| Runtime fact                                                                     | Type/documentation consequence                                             |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `Admin` is a class exported from `driver/admin.js`                               | It can be declared as `export class Admin`                                 |
| constructor accepts `db`                                                         | Constructor parameter should be a `Db`-like object, not connection options |
| `this.db = db`                                                                   | The instance exposes a `db` property at runtime                            |
| all operational methods are `async`                                              | Return type should be `Promise<...>`                                       |
| results are returned from `executeCommand()`                                     | Use raw object-like result types unless deeper result types exist          |
| fixed wrappers accept `options = {}`                                             | Options parameter should be optional                                       |
| `validateCollection(collectionName, options = {})` takes a string first argument | First parameter should be `string`                                         |
| `validateCollection()` spreads `options` into the command                        | Its options type must remain open-ended                                    |

These facts come directly from the class implementation, not from external driver expectations.

---

### **3. Minimal Source-Faithful Declaration**

A minimal declaration should not pretend that `Admin` normalizes replies, validates option shapes, or owns resources. This is the smallest useful contract:

```ts picker
export type RawMongoCommand = Record<string, unknown>;
export type RawMongoCommandReply = Record<string, unknown>;
export type RawMongoCommandOptions = Record<string, unknown>;

export class Admin {
  constructor(db: Db);

  db: Db;

  command(
    command: RawMongoCommand,
    options?: RawMongoCommandOptions
  ): Promise<RawMongoCommandReply>;

  buildInfo(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  serverStatus(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  ping(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  listDatabases(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  replSetGetStatus(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  validateCollection(
    collectionName: string,
    options?: RawMongoCommandOptions
  ): Promise<RawMongoCommandReply>;
}
```

This declaration intentionally uses generic object-like command and reply shapes. The implementation returns the raw result from the lower command path, and `MongoClient.executeCommand()` itself returns the result from `conn.command(finalCommand, options)` after building the final command and releasing the connection in `finally`.

> **Note**
> Do not type `ping()` as `Promise<boolean>`. The source sends `{ ping: 1 }` and returns the raw command reply.

---

### **4. Better Declaration With Local Helper Types**

For editor support, a slightly richer declaration can make the intent clearer while still staying faithful to the runtime.

```ts picker
export interface RawMongoSessionLike {
  id: unknown;
  inTransaction?: boolean;
  txnNumber?: number;
  isStartingTransaction?: boolean;
}

export interface AdminCommandOptions {
  session?: RawMongoSessionLike | null;

  /**
   * Open-ended by design.
   *
   * RawMongo's Admin methods do not validate option keys.
   * For validateCollection(), these keys are also spread into
   * the command document.
   */
  [key: string]: unknown;
}

export type AdminCommandDocument = Record<string, unknown>;
export type AdminCommandReply = Record<string, unknown>;

export class Admin {
  constructor(db: Db);

  readonly db: Db;

  command(
    command: AdminCommandDocument,
    options?: AdminCommandOptions
  ): Promise<AdminCommandReply>;

  buildInfo(options?: AdminCommandOptions): Promise<AdminCommandReply>;
  serverStatus(options?: AdminCommandOptions): Promise<AdminCommandReply>;
  ping(options?: AdminCommandOptions): Promise<AdminCommandReply>;
  listDatabases(options?: AdminCommandOptions): Promise<AdminCommandReply>;
  replSetGetStatus(options?: AdminCommandOptions): Promise<AdminCommandReply>;

  validateCollection(
    collectionName: string,
    options?: AdminCommandOptions
  ): Promise<AdminCommandReply>;
}
```

The optional `session` field is justified because `MongoClient.executeCommand()` checks `options.session`, then injects `lsid`, `txnNumber`, `autocommit`, and first-command `startTransaction` metadata when applicable. The session object and its transaction state live in `ClientSession`, not in `Admin`.

> **Tip**
> Keep `[key: string]: unknown` on `AdminCommandOptions`. The source accepts arbitrary option keys and forwards them.

---

### **5. Method-Specific Result Types: What Not to Invent**

It is tempting to write types like this:

```ts picker
// Avoid presenting this as source-guaranteed.
type PingResult = { ok: 1 };
type ListDatabasesResult = { databases: Array<{ name: string }> };
```

Those shapes may match common server replies, but `admin.js` does not enforce them. The module does not inspect `ok`, extract `databases`, or normalize `serverStatus()` output. Every method returns whatever the lower command pipeline returns.

A safer compromise is to expose loose aliases:

```ts picker
export type PingReply = AdminCommandReply;
export type BuildInfoReply = AdminCommandReply;
export type ServerStatusReply = AdminCommandReply;
export type ListDatabasesReply = AdminCommandReply;
export type ReplSetGetStatusReply = AdminCommandReply;
export type ValidateCollectionReply = AdminCommandReply;
```

This gives names to concepts without claiming structure the RawMongo source does not guarantee.

---

### **6. Special Typing Note: `validateCollection()`**

`validateCollection()` deserves a separate documentation note in type comments because it behaves differently from the rest of the class. It does not call `command()`. It builds:

```js picker
const cmd = {
  validate: collectionName,
  ...options
};
```

then executes against `this.db.databaseName`. That means `options` are both command-body fields and execution options for this one method.

A source-faithful JSDoc block should say that directly:

```ts picker
/**
 * Validate a collection in the parent Db context.
 *
 * Runtime behavior:
 * - builds { validate: collectionName, ...options }
 * - executes against db.databaseName, not forced "admin"
 * - passes the same options object to executeCommand()
 *
 * Because options are spread after `validate`, an options.validate key
 * overrides the collectionName argument.
 */
validateCollection(
  collectionName: string,
  options?: AdminCommandOptions
): Promise<AdminCommandReply>;
```

> **Warning**
> Do not type `validateCollection()` as if its options are execution-only. In this implementation, those keys are also command-body fields.

---

### **7. Suggested JSDoc for JavaScript Projects**

If the project stays JavaScript-only, JSDoc can still provide strong editor hints without adding a TypeScript build step.

```js picker
/**
 * @typedef {Record<string, unknown>} AdminCommandDocument
 * @typedef {Record<string, unknown>} AdminCommandReply
 *
 * @typedef {Object.<string, unknown> & {
 *   session?: import("./session.js").ClientSession | null
 * }} AdminCommandOptions
 */

/**
 * Helper for running server-level administrative commands.
 *
 * Most methods execute against the "admin" database.
 * validateCollection() is the exception: it executes against
 * the Db that created this Admin instance.
 */
export class Admin {
  /**
   * @param {import("./db.js").Db} db
   */
  constructor(db) {
    this.db = db;
  }

  /**
   * @param {AdminCommandDocument} command
   * @param {AdminCommandOptions} [options]
   * @returns {Promise<AdminCommandReply>}
   */
  async command(command, options = {}) {
    return this.db.client.executeCommand("admin", command, options);
  }
}
```

This style matches the source architecture: `Db.admin()` creates the helper with `new Admin(this)`, while `Db.command()` remains the database-scoped command path and `executeDbAdminCommand()` is marked internal/legacy.

---

### **8. Declaration for `Db.admin()` Integration**

Because the common creation path is `db.admin()`, declarations should type that method too:

```ts picker
export class Db {
  readonly client: MongoClient;
  readonly databaseName: string;

  command(
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  admin(): Admin;

  /**
   * Internal / legacy helper in the JavaScript source.
   * Prefer db.admin().command(...) for public admin usage.
   */
  executeDbAdminCommand(
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}
```

The distinction matters because `Db.command()` executes against `this.databaseName`, `admin()` returns `new Admin(this)`, and `executeDbAdminCommand()` calls the admin database but is explicitly labeled as internal/legacy in the source.

---

### **9. Declaration for `MongoClient.executeCommand()`**

`Admin` relies on `executeCommand()`, but the source comment labels it as an internal method used by `Db` and `Collection`. A type declaration can include it for internal packages, but public application docs should not encourage direct use unless the project intentionally exposes it.

```ts picker
export class MongoClient {
  db(dbName?: string): Db;
  startSession(options?: Record<string, unknown>): ClientSession;
  close(): Promise<void>;

  /**
   * Internal command seam.
   *
   * Adds $db, injects session/transaction fields when options.session is present,
   * sends the command through a pooled connection, and releases the connection
   * in finally.
   */
  executeCommand(
    dbName: string,
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}
```

This declaration should be treated as an explanation of the shared command seam. It should not replace the clearer public surfaces: `Admin`, `Db.command()`, and `Collection` helpers.

---

### **10. Typing `Collection.validate()` as the Adjacent Alternative**

A complete editor story should document the adjacent validation path too. `Collection.validate()` builds `{ validate: this.collectionName, ...options }` and executes on the collection’s parent database through `Collection.execute()`. Collection-level sharding helpers call the admin database directly with fully qualified namespaces, which reinforces that admin-context traffic is distributed by operation scope.

```ts picker
export class Collection {
  readonly collectionName: string;
  readonly dbName: string;

  validate(
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  getShardVersion(): Promise<Record<string, unknown>>;

  analyzeShardKey(
    key: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  configureQueryAnalyzer(
    options: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}
```

> **Tip**
> In docs and editor comments, point users to `collection.validate()` when they already have a collection handle, and to `db.command({ validate: name }, options)` when they need clean command/options separation.

---

### **11. Recommended Type-Doc Comments for Each `Admin` Method**

Use comments that describe the actual behavior without promising result structures.

```ts picker
/**
 * Execute an arbitrary command against the "admin" database.
 * Raw command escape hatch. Does not validate or sanitize command names.
 */
command(command: AdminCommandDocument, options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute { buildInfo: 1 } against the "admin" database.
 * Returns the raw command reply.
 */
buildInfo(options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute { serverStatus: 1 } against the "admin" database.
 * Returns the raw command reply.
 */
serverStatus(options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute { ping: 1 } against the "admin" database.
 * Returns the raw command reply, not a boolean.
 */
ping(options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute { listDatabases: 1 } against the "admin" database.
 * Returns the raw command reply, not only the databases array.
 */
listDatabases(options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute { replSetGetStatus: 1 } against the "admin" database.
 * No local topology check is performed by Admin.
 */
replSetGetStatus(options?: AdminCommandOptions): Promise<AdminCommandReply>;

/**
 * Execute a db-scoped validate command against the parent Db name.
 *
 * Builds { validate: collectionName, ...options } and passes the same
 * options object to the execution layer.
 */
validateCollection(collectionName: string, options?: AdminCommandOptions): Promise<AdminCommandReply>;
```

These comments map one-to-one to the method bodies in `admin.js`.

---

### **12. Type-Level Red Flags**

Use this checklist when reviewing TypeScript declarations, generated docs, or IDE metadata.

| Red flag                                               | Why it is wrong                             |
| ------------------------------------------------------ | ------------------------------------------- |
| `ping(): Promise<boolean>`                             | `ping()` returns raw command reply          |
| `listDatabases(): Promise<Array<...>>`                 | source returns raw command reply            |
| `AdminOptions` with a closed set of keys               | source forwards arbitrary options           |
| `validateCollection()` options typed as execution-only | source spreads options into command body    |
| `Admin extends EventEmitter`                           | source class does not extend `EventEmitter` |
| `admin.close()` in declarations                        | no such method exists                       |
| constructor accepts URL/options                        | constructor accepts a `Db` instance         |
| `db.admin(): Db`                                       | source returns `new Admin(this)`            |

The last row is especially important because `db.js` has a stale nearby comment about returning a `Db` instance for the admin database, but the executable method returns `new Admin(this)`. Declarations must follow the executed method, not the stale comment.

---

### **13. Example Internal `.d.ts` File**

A compact project-local declaration file could look like this:

```ts picker
// rawmongo-admin.d.ts

export type RawMongoCommandDocument = Record<string, unknown>;
export type RawMongoCommandReply = Record<string, unknown>;

export interface RawMongoCommandOptions {
  session?: ClientSession | null;
  [key: string]: unknown;
}

export class Admin {
  constructor(db: Db);

  readonly db: Db;

  command(
    command: RawMongoCommandDocument,
    options?: RawMongoCommandOptions
  ): Promise<RawMongoCommandReply>;

  buildInfo(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;
  serverStatus(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;
  ping(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;
  listDatabases(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;
  replSetGetStatus(options?: RawMongoCommandOptions): Promise<RawMongoCommandReply>;

  validateCollection(
    collectionName: string,
    options?: RawMongoCommandOptions
  ): Promise<RawMongoCommandReply>;
}

export class Db {
  readonly client: MongoClient;
  readonly databaseName: string;

  command(
    command: RawMongoCommandDocument,
    options?: RawMongoCommandOptions
  ): Promise<RawMongoCommandReply>;

  admin(): Admin;
}

export class MongoClient {
  db(dbName?: string): Db;
  startSession(options?: Record<string, unknown>): ClientSession;
  close(): Promise<void>;
}

export class ClientSession {
  readonly client: MongoClient;
  readonly options: Record<string, unknown>;

  id: unknown;
  inTransaction: boolean;
  txnNumber: number;
  isStartingTransaction: boolean;
  hasEnded: boolean;

  startTransaction(options?: Record<string, unknown>): void;
  commitTransaction(): Promise<void>;
  abortTransaction(): Promise<void>;
  withTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: Record<string, unknown>
  ): Promise<T>;
  endSession(): void;
}
```

This declaration reflects the visible runtime state in `Admin`, `Db`, `MongoClient`, and `ClientSession`: the public helper is constructed from a `Db`, commands return raw objects, sessions are attached through `options.session`, and session state owns transaction flags and teardown behavior.

---

### **14. Summary**

The safest type story for `driver/admin.js` is intentionally loose:

* declare `Admin` as a public class because it is re-exported from the package root
* declare the constructor as `constructor(db: Db)`
* declare all operational methods as returning raw object-like promises
* keep `options` open-ended
* document `options.session`, but do not make sessions an `Admin` concern
* explicitly document `validateCollection()` as the db-scoped exception
* do not add event, close, retry, boolean-health, or normalized-result types that the source does not implement

Good type declarations should make RawMongo easier to use without making the API look safer, narrower, or more normalized than it really is.
