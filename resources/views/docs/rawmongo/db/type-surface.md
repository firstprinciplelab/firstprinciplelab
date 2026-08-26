---
title: Source-Inferred Type Surface 
description: CHAPTER 20 — Source-Inferred Type Surface and Pseudo-Declarations
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Source-Inferred Type Surface 
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the `Db` module’s type surface as it can be inferred from the executable JavaScript source. RawMongo’s `Db` file is plain JavaScript, not a TypeScript declaration file, so the types below are **source-inferred documentation types**, not separately shipped `.d.ts` guarantees. When the code forwards raw MongoDB replies without normalization, the return type is intentionally documented as a generic object.

### **1. Type Surface Overview**

`db.js` exports one class:

```js picker
export class Db { ... }
```

The class depends on adjacent modules:

```js picker
import { Collection } from './collection.js';
import { Admin } from './admin.js';
import { ChangeStream } from './change_stream.js';
import { AggregationCursor } from './cursor.js';
```

#### **1.1 Exported type**

| Export | Runtime type | Source file role                                   |
| ------ | ------------ | -------------------------------------------------- |
| `Db`   | class        | database-scoped command router and wrapper factory |

#### **1.2 Referenced adjacent runtime types**

| Type name           | Imported?      | Created by `Db`?                  | Stable from `Db` perspective?                   |
| ------------------- | -------------- | --------------------------------- | ----------------------------------------------- |
| `Collection`        | ✅ Yes          | ✅ `collection()`, `collections()` | Public adjacent dependency                      |
| `Admin`             | ✅ Yes          | ✅ `admin()`                       | Public adjacent dependency                      |
| `ChangeStream`      | ✅ Yes          | ✅ `watch()`                       | Public adjacent dependency                      |
| `AggregationCursor` | ✅ Yes          | ✅ `aggregate()`                   | Public adjacent dependency                      |
| `MongoClient`       | ❌ Not imported | ❌ supplied to constructor         | External dependency from adjacent client module |

> Note
> `MongoClient` is not imported in `db.js`; it is accepted structurally through the constructor and is expected to provide methods such as `executeCommand()` and `db()`.

### **2. Core Source-Inferred Declarations**

The following pseudo-declarations describe what the source proves.

```ts picker
class Db {
  client: MongoClientLike;
  databaseName: string;
  options: Record<string, unknown>;
  readPreference: unknown;
  readConcern: unknown;
  writeConcern: unknown;

  constructor(
    client: MongoClientLike,
    databaseName: string,
    options?: DbConstructorOptions
  );
}
```

#### **2.1 `MongoClientLike` structural requirement**

`db.js` itself requires only a small subset of client behavior.

```ts picker
interface MongoClientLike {
  executeCommand(
    dbName: string,
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  db(name?: string): Db;
}
```

Additional client capabilities such as `startSession()`, `close()`, and `watch()` are used by adjacent modules and examples, but `db.js` directly depends only on `executeCommand()` and `db()`.

#### **2.2 Constructor options**

```ts picker
interface DbConstructorOptions {
  readPreference?: unknown;
  readConcern?: unknown;
  writeConcern?: unknown;

  [key: string]: unknown;
}
```

##### **Constructor defaulting**

```js picker
this.options = options;
this.readPreference = options.readPreference || 'primary';
this.readConcern = options.readConcern;
this.writeConcern = options.writeConcern;
```

| Field            | Source-inferred type | Default     |
| ---------------- | -------------------- | ----------- |
| `options`        | object               | `{}`        |
| `readPreference` | unknown / string     | `'primary'` |
| `readConcern`    | unknown              | `undefined` |
| `writeConcern`   | unknown              | `undefined` |

> Warning
> These fields are stored, but `db.js` does not automatically apply them to every outgoing command.

### **3. Full Method Declaration Index**

This section gives the complete source-inferred method surface.

#### **3.1 Wrapper and identity methods**

```ts picker
collection(name: string, options?: Record<string, unknown>): Collection;

admin(): Admin;

getMongo(): MongoClientLike;

getName(): string;

getCollection(name: string): Collection;

getSiblingDB(name: string): Db;
```

| Method            | Returns       | Server I/O at call time? |
| ----------------- | ------------- | ------------------------ |
| `collection()`    | `Collection`  | No                       |
| `admin()`         | `Admin`       | No                       |
| `getMongo()`      | client object | No                       |
| `getName()`       | `string`      | No                       |
| `getCollection()` | `Collection`  | No                       |
| `getSiblingDB()`  | `Db`          | No                       |

#### **3.2 Low-level command methods**

```ts picker
command(
  command: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

runCommand(
  command: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

executeDbAdminCommand(
  command: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;
```

These are the methods that preserve a real separate execution-options object.

#### **3.3 Database and collection lifecycle methods**

```ts picker
createCollection(
  name: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

dropCollection(
  name: string
): Promise<Record<string, unknown>>;

renameCollection(
  fromCollection: string,
  toCollection: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

collections(
  options?: Record<string, unknown>
): Promise<Collection[]>;

dropDatabase(): Promise<Record<string, unknown>>;

stats(
  options?: { scale?: unknown; [key: string]: unknown }
): Promise<Record<string, unknown>>;
```

#### **3.4 View and collection-info methods**

```ts picker
createView(
  name: string,
  source: string,
  pipeline: unknown[],
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

getCollectionInfos(
  filter?: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>[]>;

getCollectionNames(): Promise<string[]>;
```

#### **3.5 Index methods**

```ts picker
createIndex(
  collectionName: string,
  indexSpec: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

createIndexes(
  collectionName: string,
  indexSpecs: IndexSpec[],
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

dropIndex(
  collectionName: string,
  indexName: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

dropIndexes(
  collectionName: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

listIndexes(
  collectionName: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>[]>;

indexInformation(
  collectionName: string,
  options?: Record<string, unknown>
): Promise<Record<string, [string, unknown][]>>;
```

Source-inferred index spec shape:

```ts picker
interface IndexSpec {
  key: Record<string, unknown>;
  name?: string;

  [key: string]: unknown;
}
```

> Warning
> `createIndexes()` mutates `IndexSpec` objects by assigning `spec.name` when it is missing.

#### **3.6 User, auth, profiling, logging, and shell helper methods**

```ts picker
addUser(
  username: string,
  password: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

removeUser(
  username: string,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

authenticate(): Promise<never>;

logout(): Promise<{ ok: 1 }>;

listCommands(): Promise<Record<string, unknown>>;

getProfilingStatus(): Promise<Record<string, unknown>>;

setProfilingLevel(
  level: number,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;

getLogComponents(): Promise<Record<string, unknown>>;

setLogLevel(
  level: unknown,
  component?: string
): Promise<Record<string, unknown>>;

printShardingStatus(): void;

commandHelp(command: unknown): void;
```

#### **3.7 Lazy execution methods**

```ts picker
watch(
  pipeline?: unknown[],
  options?: Record<string, unknown>
): ChangeStream;

aggregate(
  pipeline: unknown[],
  options?: Record<string, unknown>
): AggregationCursor;
```

These return execution objects immediately and defer network work until consumption.

### **4. Source-Inferred Return Shape Details**

Many methods return raw server replies. RawMongo does not normalize those replies in `Db`.

#### **4.1 Raw reply methods**

These return whatever `client.executeCommand()` resolves with.

| Method                    | Return shape             |
| ------------------------- | ------------------------ |
| `command()`               | raw command reply object |
| `runCommand()`            | raw command reply object |
| `executeDbAdminCommand()` | raw command reply object |
| `createCollection()`      | raw command reply object |
| `dropCollection()`        | raw command reply object |
| `renameCollection()`      | raw command reply object |
| `dropDatabase()`          | raw command reply object |
| `stats()`                 | raw command reply object |
| `createView()`            | raw command reply object |
| `createIndex()`           | raw command reply object |
| `createIndexes()`         | raw command reply object |
| `dropIndex()`             | raw command reply object |
| `dropIndexes()`           | raw command reply object |
| `addUser()`               | raw command reply object |
| `removeUser()`            | raw command reply object |
| `listCommands()`          | raw command reply object |
| `getProfilingStatus()`    | raw command reply object |
| `setProfilingLevel()`     | raw command reply object |
| `getLogComponents()`      | raw command reply object |
| `setLogLevel()`           | raw command reply object |

#### **4.2 Transformed return methods**

These methods transform the command reply.

| Method                  | Source path                             | Returned shape |     |                           |
| ----------------------- | --------------------------------------- | -------------- | --- | ------------------------- |
| `collections()`         | `res.cursor?.firstBatch                 |                | []` | `Collection[]`            |
| `getCollectionInfos()`  | `res.cursor?.firstBatch                 |                | []` | raw metadata object array |
| `getCollectionNames()`  | `infos.map(info => info.name)`          | `string[]`     |     |                           |
| `listIndexes()`         | `res.cursor?.firstBatch                 |                | []` | raw index document array  |
| `indexInformation()`    | `Object.entries(idx.key)` by index name | object map     |     |                           |
| `logout()`              | fixed object literal                    | `{ ok: 1 }`    |     |                           |
| `printShardingStatus()` | warning only                            | `undefined`    |     |                           |
| `commandHelp()`         | warning only                            | `undefined`    |     |                           |

### **5. Option Type Categories**

The same JavaScript type, `object`, is used for several distinct meanings. The type surface should not hide that difference.

#### **5.1 Constructor options**

```ts picker
new Db(client, databaseName, {
  readPreference?: unknown,
  readConcern?: unknown,
  writeConcern?: unknown,
  ...extra
})
```

Stored on the instance. Not automatically applied to commands by `db.js`.

#### **5.2 Execution options**

These are passed as a separate argument to `MongoClient.executeCommand()`.

```ts picker
db.command(command, executionOptions);
db.runCommand(command, executionOptions);
db.executeDbAdminCommand(command, executionOptions);
```

Example:

```js picker
await db.command({ ping: 1 }, { session });
```

#### **5.3 Command-shaping helper options**

These are spread into the command document.

```js picker
await db.createCollection('events', {
  capped: true,
  size: 1048576
});
```

Effective command:

```js picker
{
  create: 'events',
  capped: true,
  size: 1048576
}
```

#### **5.4 Lazy cursor/stream options**

These are stored on returned execution objects and used later.

```js picker
const cursor = db.aggregate(pipeline, { session, batchSize: 100 });
const stream = db.watch(pipeline, { fullDocument: 'default' });
```

The network call happens later, not when the method is called.

### **6. Type-Level Warning Cases**

These are behaviors that type signatures alone cannot express cleanly.

#### **6.1 `createIndex()` option placement**

Signature:

```ts picker
createIndex(collectionName, indexSpec, options?)
```

Source behavior:

```js picker
return this.createIndexes(collectionName, [ { key: indexSpec, ...options } ]);
```

That means `options` becomes part of the generated **index spec**, not command execution options.

#### **6.2 `stats()` accepts an object but reads only `scale`**

Source behavior:

```js picker
return this.command({ dbStats: 1, scale: options.scale || 1 });
```

All option keys except `scale` are ignored by `stats()`.

#### **6.3 `setLogLevel()` accepts any `level` value in code**

The source does not validate `level`.

```js picker
const verbosity = component ? { [component]: level } : { verbosity: level };
```

The docs describe `level` as `unknown` in the pseudo-declaration because the JavaScript code does not enforce `number`.

#### **6.4 `commandHelp(command)` ignores `command`**

The argument exists, but the method does not read it.

```js picker
commandHelp(command) {
  console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
}
```

### **7. Pseudo-TypeScript Declaration Block**

This block summarizes the whole `Db` surface in one place.

```ts picker
export class Db {
  client: MongoClientLike;
  databaseName: string;
  options: Record<string, unknown>;
  readPreference: unknown;
  readConcern: unknown;
  writeConcern: unknown;

  constructor(
    client: MongoClientLike,
    databaseName: string,
    options?: DbConstructorOptions
  );

  collection(name: string, options?: Record<string, unknown>): Collection;
  createCollection(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  dropCollection(name: string): Promise<Record<string, unknown>>;
  renameCollection(
    fromCollection: string,
    toCollection: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  collections(options?: Record<string, unknown>): Promise<Collection[]>;

  dropDatabase(): Promise<Record<string, unknown>>;
  stats(options?: { scale?: unknown; [key: string]: unknown }): Promise<Record<string, unknown>>;

  command(
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  admin(): Admin;

  executeDbAdminCommand(
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  createIndex(
    collectionName: string,
    indexSpec: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  createIndexes(
    collectionName: string,
    indexSpecs: IndexSpec[],
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  dropIndex(
    collectionName: string,
    indexName: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  dropIndexes(
    collectionName: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  listIndexes(
    collectionName: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>[]>;

  indexInformation(
    collectionName: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, [string, unknown][]>>;

  addUser(
    username: string,
    password: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  removeUser(
    username: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  authenticate(): Promise<never>;
  logout(): Promise<{ ok: 1 }>;

  watch(
    pipeline?: unknown[],
    options?: Record<string, unknown>
  ): ChangeStream;

  aggregate(
    pipeline: unknown[],
    options?: Record<string, unknown>
  ): AggregationCursor;

  getMongo(): MongoClientLike;
  getName(): string;
  getCollection(name: string): Collection;
  getSiblingDB(name: string): Db;

  runCommand(
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  createView(
    name: string,
    source: string,
    pipeline: unknown[],
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  getCollectionInfos(
    filter?: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>[]>;

  getCollectionNames(): Promise<string[]>;

  listCommands(): Promise<Record<string, unknown>>;
  getProfilingStatus(): Promise<Record<string, unknown>>;
  setProfilingLevel(
    level: number,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  getLogComponents(): Promise<Record<string, unknown>>;
  setLogLevel(
    level: unknown,
    component?: string
  ): Promise<Record<string, unknown>>;

  printShardingStatus(): void;
  commandHelp(command: unknown): void;
}

interface DbConstructorOptions {
  readPreference?: unknown;
  readConcern?: unknown;
  writeConcern?: unknown;
  [key: string]: unknown;
}

interface IndexSpec {
  key: Record<string, unknown>;
  name?: string;
  [key: string]: unknown;
}

interface MongoClientLike {
  executeCommand(
    dbName: string,
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;

  db(name?: string): Db;
}
```

> Note
> The declaration above intentionally uses broad types for raw MongoDB command documents and replies because `Db` forwards them without schema-level normalization.

### **8. Practical JSDoc Patterns**

For JavaScript projects, source-compatible JSDoc can make `Db` usage clearer without pretending RawMongo validates shapes it does not validate.

#### **8.1 Annotate raw command helpers**

```js picker
/**
 * @param {import('#rawmongo').Db} db
 * @param {object} command
 * @returns {Promise<object>}
 */
async function runDbCommand(db, command) {
  return db.command(command);
}
```

#### **8.2 Annotate collection metadata usage**

```js picker
/**
 * @param {import('#rawmongo').Db} db
 * @returns {Promise<string[]>}
 */
async function listNames(db) {
  return db.getCollectionNames();
}
```

#### **8.3 Annotate index specs carefully**

```js picker
/**
 * @param {import('#rawmongo').Db} db
 * @param {Array<{ key: object, name?: string }>} specs
 */
async function ensureIndexes(db, specs) {
  await db.createIndexes(
    'users',
    specs.map(spec => ({ ...spec, key: { ...spec.key } }))
  );
}
```

The clone avoids the caller-visible mutation path.

### **9. Type-Safe Usage Guidelines**

#### **9.1 Treat raw replies as unknown until checked**

Because `Db` returns raw server replies for many methods, avoid assuming fields exist unless your command path guarantees them.

```js picker
const reply = await db.command({ ping: 1 });

if (reply && reply.ok === 1) {
  console.log('ping succeeded');
}
```

#### **9.2 Type helper options by command intent**

Avoid broad pass-through option objects at call sites.

##### **Less safe**

```js picker
await db.createCollection(name, userInput);
```

##### **Safer**

```js picker
const options = {};

if (userInput.capped === true) {
  options.capped = true;
}

if (Number.isInteger(userInput.size) && userInput.size > 0) {
  options.size = userInput.size;
}

await db.createCollection(name, options);
```

#### **9.3 Use explicit wrappers for exact command shapes**

```js picker
/**
 * @param {Db} db
 * @param {string} collectionName
 */
async function dropCollectionByName(db, collectionName) {
  return db.command({ drop: collectionName });
}
```

This avoids helper option ambiguity when you do not need helper ergonomics.

### **10. Testing with Structural Types**

Because `Db` only needs a structural client for many tests, fake clients are straightforward.

```js picker
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1, cursor: { firstBatch: [] } };
  },

  db(name) {
    return new Db(this, name);
  }
};

const db = new Db(fakeClient, 'app');

await db.getCollectionInfos();

console.log(calls[0]);
```

#### **10.1 Minimum fake-client contract**

| Test target               | Fake client needs                                                           |
| ------------------------- | --------------------------------------------------------------------------- |
| wrapper-only methods      | `db(name)` for `getSiblingDB()`                                             |
| immediate command methods | `executeCommand()`                                                          |
| metadata methods          | `executeCommand()` returning `{ cursor: { firstBatch: [] } }`               |
| `aggregate()` lazy tests  | `executeCommand()` returning `{ ok: 1, cursor: { id: 0, firstBatch: [] } }` |
| `watch()` lazy tests      | same as aggregate after initialization                                      |

### **11. Stability Notes for Type Consumers**

#### **11.1 Stable public type expectations**

| Type expectation                                               | Status      |
| -------------------------------------------------------------- | ----------- |
| `Db` is a class export                                         | ✅ Confirmed |
| wrapper methods return adjacent runtime objects                | ✅ Confirmed |
| low-level command methods return promises of raw reply objects | ✅ Confirmed |
| metadata helpers return transformed arrays/maps                | ✅ Confirmed |
| `watch()` returns `ChangeStream` immediately                   | ✅ Confirmed |
| `aggregate()` returns `AggregationCursor` immediately          | ✅ Confirmed |

#### **11.2 Use caution with these inferred details**

| Detail                                       | Why to be careful                                                    |
| -------------------------------------------- | -------------------------------------------------------------------- |
| exact raw reply object shape                 | depends on command/server reply, not normalized by `Db`              |
| exact accepted command fields                | forwarded to server; not validated by `Db`                           |
| internal cursor namespace `"<db>.1"`         | current implementation detail                                        |
| `setLogLevel()` accepting non-number `level` | code allows it, but server may reject it                             |
| generated index name format                  | current source behavior, but not a separately declared type contract |
| instance fields being publicly writable      | JavaScript allows it, but code does not design mutation-safe setters |

### **12. Confirmed Implementation Notes**

| Behavior                                                                                                                         | Status      | Why it matters                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------ |
| `Db` is the only export from `db.js`                                                                                             | ✅ Confirmed | The module’s public type surface is a single class                       |
| `Db` imports `Collection`, `Admin`, `ChangeStream`, and `AggregationCursor` directly                                             | ✅ Confirmed | Wrapper-return types are source-proven                                   |
| The constructor stores `client`, `databaseName`, `options`, `readPreference`, `readConcern`, and `writeConcern`                  | ✅ Confirmed | These are the only instance fields initialized by `Db`                   |
| `MongoClient` is structurally required rather than imported by `db.js`                                                           | ✅ Confirmed | Tests can use fake clients with `executeCommand()` and `db()`            |
| Raw command helpers return raw promise replies                                                                                   | ✅ Confirmed | Return types must remain broad                                           |
| `collections()`, `getCollectionInfos()`, `getCollectionNames()`, `listIndexes()`, and `indexInformation()` transform raw replies | ✅ Confirmed | These are the main non-raw return shapes                                 |
| `authenticate()` is best represented as `Promise<never>`                                                                         | ✅ Confirmed | It always throws before returning                                        |
| `logout()` is best represented as `Promise<{ ok: 1 }>`                                                                           | ✅ Confirmed | It returns a fixed object literal                                        |
| `watch()` and `aggregate()` are non-promise factory methods                                                                      | ✅ Confirmed | Network execution is lazy and belongs to returned objects                |
| Type signatures cannot express helper option-routing hazards by themselves                                                       | ✅ Confirmed | Documentation must preserve the execution-vs-command-options distinction |

Reply: “Begin Chapter 21” to continue.
