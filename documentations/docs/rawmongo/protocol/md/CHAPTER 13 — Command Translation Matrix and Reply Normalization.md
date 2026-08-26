# **RawMongo — `src/rawmongo/core/protocol.js` Documentation**

## **CHAPTER 13 — Command Translation Matrix and Reply Normalization**

## *(Production-Grade, Enterprise-Level Documentation)*

This chapter answers one practical question: **what does `WireProtocol` actually receive from the rest of RawMongo?** The protocol layer never invents MongoDB commands. It only serializes the final command document and optional protocol sequence data it is handed. So the most useful appendix after the API chapters is a **source-truth mapping** from high-level driver calls to the exact command shapes and reply transformations around `protocol.js`.

> **Note**
> ✅ Confirmed: `WireProtocol` sees the **post-shaped command**, after `$db` injection and any session/transaction decoration in `MongoClient.executeCommand()`.

> **Warning**
> `lazyDocuments` is **not** a wire-field. It is request metadata stored by `pool.js` so the reply can stay raw for cursor iteration.

---

# **1. Shared Translation Rules**

Before looking at individual methods, these rules apply across the stack.

## **1.1 `$db` is injected above the protocol layer**

`MongoClient.executeCommand(dbName, command, options)` clones the command into:

```js
const finalCommand = { ...command, $db: dbName };
```

Then it optionally adds session and transaction fields, acquires a connection, and calls:

```js
conn.command(finalCommand, options);
```

So `protocol.js` never decides the target database on its own.

## **1.2 Session and transaction fields are injected above the protocol layer**

When `options.session` is present, `MongoClient.executeCommand()` injects:

* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first in-transaction command only

Again, `WireProtocol` only serializes the already-finalized document.

## **1.3 `insertMany()` is the main place RawMongo uses protocol document sequences**

Most commands are body-only. The main source-level exception is `Collection.insertMany()`, which sends:

* a compact body command in Section Kind `0`
* actual insert documents through protocol options:

  * `documents`
  * `identifier: "documents"`

## **1.4 Raw vs normalized replies are decided above the protocol layer**

`WireProtocol` decodes replies into a message object. After that:

* `pool.js` may eagerly materialize `cursor.firstBatch` / `nextBatch`
* `cursor.js` may keep them raw and parse one doc at a time
* higher driver methods may transform the raw server reply into friendlier return shapes

---

# **2. Collection-Level Command Mapping**

## **2.1 Read operations**

| Public entry point                           | Command body built before protocol                                                                                       | Target DB     | Protocol options                       | Public return shape |   |     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------- | ------------------- | - | --- |
| `collection.find(filter, options)`           | built later by `FindCursor._buildFindCommand()` as `{ find, filter, ...modifiers, ...commandOptions }`                   | collection DB | cursor path uses `lazyDocuments: true` | `FindCursor`        |   |     |
| `collection.findOne(filter, options)`        | same as `find()`, plus `.limit(1)` on the cursor modifiers                                                               | collection DB | lazy cursor path                       | first doc or `null` |   |     |
| `collection.aggregate(pipeline, options)`    | built later by `AggregationCursor._buildAggCommand()` as `{ aggregate, pipeline, cursor: { batchSize }, ...cmdOptions }` | collection DB | lazy cursor path                       | `AggregationCursor` |   |     |
| `collection.distinct(key, filter, options)`  | `{ distinct: <collection>, key, query: filter, ...options }`                                                             | collection DB | none                                   | `res.values         |   | []` |
| `collection.countDocuments(filter, options)` | `{ count: <collection>, query: filter, ...options }`                                                                     | collection DB | none                                   | `res.n`             |   |     |
| `collection.estimatedDocumentCount(options)` | same implementation as `countDocuments({}, options)`                                                                     | collection DB | none                                   | `res.n`             |   |     |
| `collection.watch(pipeline, options)`        | delegated to `ChangeStream`                                                                                              | collection DB | lazy cursor path underneath            | `ChangeStream`      |   |     |

### **Important detail**

`estimatedDocumentCount()` is **not** implemented as a metadata-only fast path in this codebase. It simply calls `countDocuments({}, options)`.

## **2.2 Insert operations**

| Public entry point                          | Command body built before protocol                               | Target DB     | Protocol options                                       | Public return shape                                         |
| ------------------------------------------- | ---------------------------------------------------------------- | ------------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| `collection.insertOne(doc, options)`        | delegates to `insertMany([doc], options)`                        | collection DB | see `insertMany()`                                     | `{ acknowledged, insertedId }`                              |
| `collection.insertMany(docs, options)`      | `{ insert: <collection>, ordered: options.ordered ?? true }`     | collection DB | `{ documents: preparedDocs, identifier: "documents" }` | `{ acknowledged: true, insertedCount: res.n, insertedIds }` |
| `collection.bulkWrite(operations, options)` | no single batch command; loops and calls CRUD helpers one by one | per operation | inherited from each helper                             | aggregated synthetic result object                          |

### **Important detail**

`insertMany()` mutates input documents by assigning `_id` when missing **before** the protocol layer sees them.

## **2.3 Update and replace operations**

| Public entry point                                     | Command body built before protocol                                                                                                                     | Target DB     | Protocol options            | Public return shape                                    |                                               |               |      |                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------- | ------------------------------------------------------ | --------------------------------------------- | ------------- | ---- | -------------------------------------------------------------------------------- |
| `collection.updateOne(filter, update, options)`        | delegates to `_update(..., { ...options, multi: false })`                                                                                              | collection DB | none                        | normalized result object                               |                                               |               |      |                                                                                  |
| `collection.updateMany(filter, update, options)`       | delegates to `_update(..., { ...options, multi: true })`                                                                                               | collection DB | none                        | normalized result object                               |                                               |               |      |                                                                                  |
| `collection.replaceOne(filter, replacement, options)`  | delegates to `_update(..., { ...options, multi: false })`                                                                                              | collection DB | none                        | normalized result object                               |                                               |               |      |                                                                                  |
| internal `_update(filter, update, options)`            | `{ update: <collection>, updates: [{ q: filter, u: update, upsert: options.upsert                                                                      |               | false, multi: options.multi |                                                        | false }], ordered: options.ordered ?? true }` | collection DB | none | `{ acknowledged: true, modifiedCount, upsertedId, upsertedCount, matchedCount }` |
| `collection.findOneAndUpdate(filter, update, options)` | `{ findAndModify: <collection>, query: filter, update, new: returnDocument === "after", upsert: !!upsert, sort, fields: projection, ...otherOptions }` | collection DB | none                        | `res.value` or full `res` when `includeResultMetadata` |                                               |               |      |                                                                                  |

## **2.4 Delete operations**

| Public entry point                             | Command body built before protocol                                                                           | Target DB     | Protocol options | Public return shape                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------- | ---------------- | ------------------------------------------------------ |
| `collection.deleteOne(filter, options)`        | delegates to `_delete(..., { ...options, limit: 1 })`                                                        | collection DB | none             | `{ acknowledged: true, deletedCount: res.n }`          |
| `collection.deleteMany(filter, options)`       | delegates to `_delete(..., { ...options, limit: 0 })`                                                        | collection DB | none             | `{ acknowledged: true, deletedCount: res.n }`          |
| `collection.remove(filter, options)`           | compatibility helper; computes `limit` from `justOne` then delegates to `_delete()`                          | collection DB | none             | `{ acknowledged: true, deletedCount: res.n }`          |
| internal `_delete(filter, options)`            | `{ delete: <collection>, deletes: [{ q: filter, limit: options.limit }], ordered: options.ordered ?? true }` | collection DB | none             | normalized result object                               |
| `collection.findOneAndDelete(filter, options)` | `{ findAndModify: <collection>, query: filter, remove: true, sort, fields: projection, ...extraOptions }`    | collection DB | none             | `res.value` or full `res` when `includeResultMetadata` |

---

# **3. Collection Management, Index, and Diagnostics Mapping**

## **3.1 Index and collection-management commands**

| Public entry point                                      | Command body built before protocol                                                                   | Target DB     | Public return shape     |              |                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------- | ----------------------- | ------------ | ----------------- |
| `collection.createIndex(keys, options)`                 | delegated to `db.createIndex()`                                                                      | collection DB | raw command reply       |              |                   |
| `db.createIndex(collectionName, indexSpec, options)`    | delegates to `createIndexes(collectionName, [{ key: indexSpec, ...options }])`                       | collection DB | raw command reply       |              |                   |
| `db.createIndexes(collectionName, indexSpecs, options)` | `{ createIndexes: collectionName, indexes, ...options }` after auto-filling `spec.name` when missing | collection DB | raw command reply       |              |                   |
| `db.dropIndex(collectionName, indexName, options)`      | `{ dropIndexes: collectionName, index: indexName, ...options }`                                      | collection DB | raw command reply       |              |                   |
| `db.dropIndexes(collectionName, options)`               | same as `dropIndex(..., "*", options)`                                                               | collection DB | raw command reply       |              |                   |
| `db.listIndexes(collectionName, options)`               | `{ listIndexes: collectionName, ...options }`                                                        | collection DB | `res.cursor?.firstBatch |              | []`               |
| `collection.hideIndex(indexName)`                       | `{ collMod: <collection>, index: { name: indexName, hidden: true } }`                                | collection DB | raw command reply       |              |                   |
| `collection.unhideIndex(indexName)`                     | `{ collMod: <collection>, index: { name: indexName, hidden: false } }`                               | collection DB | raw command reply       |              |                   |
| `collection.reIndex(options)`                           | `{ reIndex: <collection>, ...options }`                                                              | collection DB | raw command reply       |              |                   |
| `collection.rename(newName, options)`                   | delegated to `db.renameCollection()`                                                                 | admin DB      | raw command reply       |              |                   |
| `db.renameCollection(from, to, options)`                | `{ renameCollection: "<db>.<from>", to: "<db>.<to>", dropTarget: options.dropTarget                  |               | false, ...options }`    | **admin** DB | raw command reply |
| `collection.drop()`                                     | delegated to `db.dropCollection()`                                                                   | collection DB | raw command reply       |              |                   |
| `db.dropCollection(name)`                               | `{ drop: name }`                                                                                     | collection DB | raw command reply       |              |                   |
| `db.createCollection(name, options)`                    | `{ create: name, ...options }`                                                                       | collection DB | raw command reply       |              |                   |
| `db.createView(name, source, pipeline, options)`        | `{ create: name, viewOn: source, pipeline, ...options }`                                             | collection DB | raw command reply       |              |                   |

## **3.2 Stats, validation, search, and shell-style helpers**

| Public entry point                               | Command body built before protocol                                                        | Target DB     | Public return shape                       |               |                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- | ------------- | ----------------------------------------- | ------------- | ----------------- |
| `collection.stats(options)`                      | `{ collStats: <collection>, scale: options.scale                                          |               | 1 }`                                      | collection DB | raw command reply |
| `db.stats(options)`                              | `{ dbStats: 1, scale: options.scale                                                       |               | 1 }`                                      | collection DB | raw command reply |
| `collection.validate(options)`                   | `{ validate: <collection>, ...options }`                                                  | collection DB | raw command reply                         |               |                   |
| `collection.mapReduce(map, reduce, options)`     | `{ mapReduce: <collection>, map: map.toString(), reduce: reduce.toString(), ...options }` | collection DB | raw command reply                         |               |                   |
| `collection.createSearchIndexes(descriptions)`   | `{ createSearchIndexes: <collection>, indexes: descriptions }`                            | collection DB | `res.indexesCreated.map(idx => idx.name)` |               |                   |
| `collection.dropSearchIndex(name)`               | `{ dropSearchIndex: <collection>, name }`                                                 | collection DB | raw command reply                         |               |                   |
| `collection.updateSearchIndex(name, definition)` | `{ updateSearchIndex: <collection>, name, definition }`                                   | collection DB | raw command reply                         |               |                   |
| `collection.listSearchIndexes(options)`          | aggregation pipeline `[ { $listSearchIndexes: options } ]`                                | collection DB | `.toArray()` from aggregation cursor      |               |                   |
| `collection.getShardVersion()`                   | `{ getShardVersion: "<db>.<collection>" }`                                                | admin DB      | raw command reply                         |               |                   |
| `collection.analyzeShardKey(key)`                | `{ analyzeShardKey: "<db>.<collection>", key }`                                           | admin DB      | raw command reply                         |               |                   |
| `collection.configureQueryAnalyzer(options)`     | `{ configureQueryAnalyzer: "<db>.<collection>", ...options }`                             | admin DB      | raw command reply                         |               |                   |
| `collection.latencyStats(options)`               | aggregation pipeline `[ { $collStats: { latencyStats: options } } ]`                      | collection DB | `.toArray()` from aggregation cursor      |               |                   |

---

# **4. Database and Admin-Level Command Mapping**

## **4.1 `Db` helpers**

| Public entry point                        | Command body built before protocol                                                                          | Target DB  | Public return shape                        |            |                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------ | ---------- | ----------------- |
| `db.command(command, options)`            | unchanged command body                                                                                      | current DB | raw command reply                          |            |                   |
| `db.runCommand(command, options)`         | alias of `db.command()`                                                                                     | current DB | raw command reply                          |            |                   |
| `db.dropDatabase()`                       | `{ dropDatabase: 1 }`                                                                                       | current DB | raw command reply                          |            |                   |
| `db.collections(options)`                 | `{ listCollections: 1, ...options }`                                                                        | current DB | maps `cursor.firstBatch` to `Collection[]` |            |                   |
| `db.getCollectionInfos(filter, options)`  | `{ listCollections: 1, filter, ...options }`                                                                | current DB | `res.cursor?.firstBatch                    |            | []`               |
| `db.getCollectionNames()`                 | uses `getCollectionInfos()`                                                                                 | current DB | array of names                             |            |                   |
| `db.listCommands()`                       | `{ listCommands: 1 }`                                                                                       | current DB | raw command reply                          |            |                   |
| `db.getProfilingStatus()`                 | `{ profile: -1 }`                                                                                           | current DB | raw command reply                          |            |                   |
| `db.setProfilingLevel(level, options)`    | `{ profile: level, ...options }`                                                                            | current DB | raw command reply                          |            |                   |
| `db.addUser(username, password, options)` | `{ createUser: username, pwd: password, roles: options.roles                                                |            | ['readWrite'], ...options }`               | current DB | raw command reply |
| `db.removeUser(username, options)`        | `{ dropUser: username, ...options }`                                                                        | current DB | raw command reply                          |            |                   |
| `db.aggregate(pipeline, options)`         | later built by `AggregationCursor` using namespace `${dbName}.1` and options `{ ...options, aggregate: 1 }` | current DB | `AggregationCursor`                        |            |                   |
| `db.watch(pipeline, options)`             | delegated to `ChangeStream`                                                                                 | current DB | `ChangeStream`                             |            |                   |

## **4.2 `Admin` helpers**

| Public entry point                                  | Command body built before protocol         | Target DB                       | Public return shape |
| --------------------------------------------------- | ------------------------------------------ | ------------------------------- | ------------------- |
| `admin.command(command, options)`                   | unchanged command body                     | **admin** DB                    | raw command reply   |
| `admin.buildInfo()`                                 | `{ buildInfo: 1 }`                         | admin DB                        | raw command reply   |
| `admin.serverStatus()`                              | `{ serverStatus: 1 }`                      | admin DB                        | raw command reply   |
| `admin.ping()`                                      | `{ ping: 1 }`                              | admin DB                        | raw command reply   |
| `admin.listDatabases()`                             | `{ listDatabases: 1 }`                     | admin DB                        | raw command reply   |
| `admin.replSetGetStatus()`                          | `{ replSetGetStatus: 1 }`                  | admin DB                        | raw command reply   |
| `admin.validateCollection(collectionName, options)` | `{ validate: collectionName, ...options }` | **parent DB, not forced admin** | raw command reply   |

> **Warning**
> `Admin.validateCollection()` is a notable exception: the generic `Admin` helper runs commands on `admin`, but `validateCollection()` explicitly executes against `this.db.databaseName`.

---

# **5. Cursor, Change Stream, Session, and Auth Mapping**

## **5.1 Cursor-generated commands**

| Internal entry point                   | Command body built before protocol                                                         | Target DB    | Protocol options                           | Reply handling                                  |                                            |                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------ | ----------------------------------------------- | ------------------------------------------ | -------------------------------- |
| `FindCursor._buildFindCommand()`       | `{ find: collName, filter: this.filter, ...this.modifiers, ...commandOptions }`            | namespace DB | `_initialize()` uses `lazyDocuments: true` | `cursor.firstBatch` retained raw for lazy parse |                                            |                                  |
| `AggregationCursor._buildAggCommand()` | `{ aggregate: collName, pipeline: this.pipeline, cursor: { batchSize: cmdOptions.batchSize |              | 1000 }, ...cmdOptions }`                   | namespace DB                                    | `_initialize()` uses `lazyDocuments: true` | `cursor.firstBatch` retained raw |
| `AbstractCursor._getMore()`            | `{ getMore: this.id, collection: collName, batchSize: this.options.batchSize               |              | 1000 }`                                    | namespace DB                                    | `lazyDocuments: true`                      | `cursor.nextBatch` retained raw  |
| `AbstractCursor.close()`               | `{ killCursors: collName, cursors: [this.id] }`                                            | namespace DB | none                                       | raw command reply ignored if success            |                                            |                                  |

## **5.2 Change stream-generated commands**

| Parent type           | Underlying cursor setup                                                                 | Final aggregate target                    | Important override                                                                   |
| --------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `Collection.watch()`  | `this.parent.aggregate(finalPipeline, this.options)`                                    | collection name                           | no special aggregate override needed                                                 |
| `Db.watch()`          | `new AggregationCursor(client, "<db>.1", finalPipeline, { ...options, aggregate: 1 })`  | aggregate command becomes `1`             | relies on `_buildAggCommand()` spreading `...cmdOptions` after `aggregate: collName` |
| `MongoClient.watch()` | `new AggregationCursor(client, "admin.1", finalPipeline, { ...options, aggregate: 1 })` | aggregate command becomes `1` on admin DB | also adds `$changeStream.allChangesForCluster = true`                                |

## **5.3 Session-generated commands**

| Public entry point            | Command body built before protocol | Target DB | Extra injection behavior                                                        |
| ----------------------------- | ---------------------------------- | --------- | ------------------------------------------------------------------------------- |
| `session.startTransaction()`  | no command yet                     | —         | only flips session state                                                        |
| `session.commitTransaction()` | `{ commitTransaction: 1 }`         | admin DB  | `MongoClient.executeCommand()` injects `lsid`, `txnNumber`, `autocommit: false` |
| `session.abortTransaction()`  | `{ abortTransaction: 1 }`          | admin DB  | same session injection as above                                                 |
| `session.endSession()`        | `{ endSessions: [this.id] }`       | admin DB  | explicitly passes `{ session: null }` to avoid recursive session injection      |

## **5.4 Handshake and auth-generated commands**

| Internal entry point                      | Command body built before protocol                                                                          | Target DB | Notes                                        |         |                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------- | -------------------------------------------- | ------- | ----------------------------------- |
| `Connection.handshake()`                  | `{ hello: 1, $db: 'admin', client: { driver, os } }`                                                        | admin DB  | sent directly through `Connection.command()` |         |                                     |
| `ScramSHA256.execute()` step 1            | `{ saslStart: 1, mechanism: 'SCRAM-SHA-256', payload: base64(clientFirstMessage), autoAuthorize: 1, $db: db |           | 'admin' }`                                   | auth DB | sent through `connection.command()` |
| `ScramSHA256.execute()` step 2            | `{ saslContinue: 1, conversationId, payload: base64(clientFinalMessage), $db: db                            |           | 'admin' }`                                   | auth DB | sent through `connection.command()` |
| `ScramSHA256.execute()` optional finalize | `{ saslContinue: 1, conversationId, payload: Buffer.alloc(0), $db: db                                       |           | 'admin' }`                                   | auth DB | sent only when `res2.done` is false |

---

# **6. What `WireProtocol` Actually Sees**

This is the most important boundary summary for maintainers.

## **6.1 Body-only command path**

For most driver methods, the protocol layer receives:

```js
protocol.encode(finalCommand, options)
```

Where:

* `finalCommand` already includes `$db`
* it may also already include `lsid`, `txnNumber`, `autocommit`, or `startTransaction`
* `options` usually contain no protocol-specific fields

Examples:

* `distinct`
* `count`
* `update`
* `delete`
* `findAndModify`
* `createIndexes`
* `dropDatabase`
* `buildInfo`
* `serverStatus`
* `getMore`
* `killCursors`

## **6.2 Body + document-sequence path**

The main explicit sequence path is:

```js
protocol.encode(
  { insert: <collection>, ordered: <bool>, $db: <db> },
  {
    documents: preparedDocs,
    identifier: 'documents'
  }
)
```

That is the cleanest example of surrounding driver logic deliberately using protocol features.

## **6.3 Lazy reply path**

For cursor operations, `WireProtocol.decodeFromReader()` returns a decoded message, but `pool.js` does **not** eagerly materialize batches because the pending request metadata says `lazyDocuments: true`.

Then `cursor.next()` later turns raw BSON into JS objects.

---

# **7. Reply Normalization Matrix**

High-level driver methods often **do not** return the raw decoded server reply object. This table shows the most important transformations after the protocol layer.

| Method                           | Raw decoded reply usage                            | Public return shape              |
| -------------------------------- | -------------------------------------------------- | -------------------------------- |
| `collection.distinct()`          | reads `res.values`                                 | array                            |
| `collection.countDocuments()`    | reads `res.n`                                      | number                           |
| `collection.insertMany()`        | reads `res.n` plus locally remembered `_id` values | synthetic insert result object   |
| `collection.insertOne()`         | unwraps `insertMany()` result                      | `{ acknowledged, insertedId }`   |
| `_update()`                      | reads `res.n`, `res.nModified`, `res.upserted`     | synthetic update result object   |
| `_delete()`                      | reads `res.n`                                      | `{ acknowledged, deletedCount }` |
| `findOneAndUpdate()`             | returns `res.value` unless `includeResultMetadata` | document or raw reply            |
| `findOneAndDelete()`             | returns `res.value` unless `includeResultMetadata` | document or raw reply            |
| `db.collections()`               | reads `res.cursor.firstBatch`                      | `Collection[]`                   |
| `db.listIndexes()`               | reads `res.cursor.firstBatch`                      | array of index specs             |
| `db.indexInformation()`          | transforms index list                              | object map                       |
| `collection.listSearchIndexes()` | uses aggregation cursor `.toArray()`               | array                            |
| `cursor.next()`                  | lazily deserializes raw batch docs                 | one document                     |
| `cursor.toArray()`               | repeatedly calls `next()`                          | array of documents               |

> **Note**
> This is why protocol debugging and API debugging are not the same task. A perfectly correct decoded reply can still be transformed into a very different public return shape by the driver layer above it.

---

# **8. Worked Translation Examples**

## **8.1 `collection.insertMany([{ name: 'Ada' }])`**

### **High-level call**

```js
await db.collection('users').insertMany([{ name: 'Ada' }]);
```

### **Collection-layer shaping**

* adds `_id` if missing
* body command:

  ```js
  { insert: 'users', ordered: true }
  ```
* protocol options:

  ```js
  { documents: preparedDocs, identifier: 'documents' }
  ```

### **MongoClient-layer shaping**

```js
{ insert: 'users', ordered: true, $db: '<db>' }
```

### **Protocol-layer effect**

* Section Kind `0`: insert command body
* Section Kind `1`: identifier `"documents"` + BSON docs

---

## **8.2 `collection.find({ active: true }).batchSize(200)`**

### **Cursor-layer shaping**

`FindCursor._buildFindCommand()` produces:

```js
{
  find: 'users',
  filter: { active: true },
  ...this.modifiers,
  ...commandOptions
}
```

### **Execution-layer shaping**

`_initialize()` calls `executeCommand(dbName, cmd, { ...options, lazyDocuments: true })`

### **Protocol-layer effect**

* body-only `OP_MSG`
* no protocol document sequence
* reply batches remain raw until `cursor.next()`

---

## **8.3 `db.watch()`**

### **Change-stream shaping**

`ChangeStream` builds:

```js
[
  { $changeStream: { fullDocument: options.fullDocument || 'default', ...resume bits } },
  ...pipeline
]
```

Then it constructs:

```js
new AggregationCursor(client, `${dbName}.1`, finalPipeline, {
  ...options,
  aggregate: 1
});
```

### **Why the override works**

`AggregationCursor._buildAggCommand()` returns:

```js
{
  aggregate: collName,
  pipeline,
  cursor: { batchSize: ... },
  ...cmdOptions
}
```

Because `...cmdOptions` is spread **after** `aggregate: collName`, the option `aggregate: 1` overwrites the namespace-derived collection name.

### **Protocol-layer effect**

A body-only aggregate command with:

```js
aggregate: 1
```

on the database’s `$db` value.

---

## **8.4 `session.commitTransaction()`**

### **Session-layer shaping**

```js
{ commitTransaction: 1 }
```

### **MongoClient-layer shaping**

Because `options.session` is present and the session is in a transaction, the final command becomes:

```js
{
  commitTransaction: 1,
  $db: 'admin',
  lsid: { id: session.id },
  txnNumber: new BSON.Long(session.txnNumber),
  autocommit: false
}
```

### **Protocol-layer effect**

Body-only `OP_MSG`, no special protocol options.

---

# **9. Maintainer Takeaways**

## **9.1 Edit the right layer**

| Desired change                                          | Primary file                     |
| ------------------------------------------------------- | -------------------------------- |
| Change binary framing, flags, sections, or decode rules | `protocol.js`                    |
| Change `$db` injection or session/transaction fields    | `mongo_client.js`                |
| Change whether replies are eager or lazy                | `pool.js` and `cursor.js`        |
| Change insert batching choice                           | `collection.js`                  |
| Change change-stream scope or aggregate target          | `change_stream.js` / `cursor.js` |
| Change auth command construction                        | `auth.js`                        |

## **9.2 The protocol layer is intentionally narrow**

`WireProtocol` does **not** know:

* which helper method built the command
* whether a command came from `Admin`, `Db`, `Collection`, `Cursor`, `Session`, or `Auth`
* whether the caller will later normalize the reply
* whether a cursor batch should stay raw or become objects

It only knows:

* the final command body
* the optional protocol sequence payload
* the bytes it must write or parse

---

# **10. Chapter Summary**

The surrounding RawMongo codebase uses `protocol.js` in a very consistent way:

* **most** operations become body-only `OP_MSG` frames
* `insertMany()` is the clearest explicit Section Kind `1` producer
* cursors and change streams deliberately carry `lazyDocuments: true` outside the wire message
* session and transaction metadata are injected before the protocol layer runs
* many public methods return **normalized driver-friendly values**, not raw decoded replies

That mapping is the clearest way to understand what `WireProtocol` is responsible for and, just as importantly, what it is **not** responsible for.

Reply: “Begin Chapter 14” to continue.
