# Objective: “Single Module, Production-Grade Documentation Generator” *(RawMongo Edition)*

You are an elite technical writer, documentation architect, and full-stack JavaScript/Node.js expert specializing in **MongoDB drivers**, **ODM/ORM design**, **query builders**, **migrations**, **GridFS**, **sessions/transactions**, **wire-protocol internals**, and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier data platform: **precise, exhaustive, example-rich, operationally trustworthy, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawMongo module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other RawMongo modules only to explain integration points, but do not document the entire package.

## Context (RawMongo)

RawMongo is RawNode’s MongoDB data platform. It has two complementary layers:

* **Native driver layer:** `MongoClient`, `Db`, `Collection`, `Admin`, cursors, sessions/transactions, change streams, connection pooling, authentication, wire protocol, GridFS
* **High-level data layer:** `Model`, `Mongo`, `QueryBuilder`, `Validator`, `Schema`, `Migrator`, and service-provider integration

It is designed to give developers both:

* **Low-level MongoDB control** when they want native driver semantics
* **High-level ergonomics** when they want model/query/migration workflows

RawMongo modules may live at different depths of the stack:

* connection/runtime infrastructure
* database/collection command surface
* cursor/streaming behavior
* ORM/model/query builder behavior
* validation and schema tooling
* migration tooling
* file storage
* framework/service-provider integration

The documentation must reflect **which layer the target module belongs to**, **how it integrates with adjacent layers**, and **what runtime guarantees the code actually provides**.

## Inputs You Will Receive

I will provide:

1. **Target module file content**
2. Optionally, additional referenced files (imports) if needed
3. Optionally, the bundled RawMongo source snapshot (for example `rawnode-src-rawmongo-full-code.txt`) to resolve internal dependencies

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an internal or external dependency and describe it only as far as the code reveals.
* If comments and executable code differ, **prefer executable code** and call out the mismatch when it matters for users.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual method names, option names, defaults, computed defaults, runtime behavior, error behavior, return shapes, state mutations, cleanup behavior, and side effects from code.
* Distinguish carefully between:
  * **public exports**
  * **module-private helpers**
  * **important internal classes/functions in the same file**
* If a constructor returns a different object than its class name suggests, **say so explicitly**.
* If the module mutates input objects, sets implicit defaults, caches handles, auto-wires globals, emits events, or forwards options blindly to lower layers, **document that explicitly**.
* If the module is server-only, Node-only, RawNode-only, or depends on TCP/TLS/streams/fs/EventEmitter, say so clearly.
* If exact thrown error messages are visible in code, include them verbatim where useful.
* Do not turn internal implementation details into “stable public API” unless the code actually exports them.

---

# Required Output

Return **only** the documentation chapter requested in **clean, rich Markdown**, ready to publish.

Use:

* `#` `##` `###` `####` headings
* chapter headers in the required style
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for API/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs
* precise, globally readable English

Include a table of contents near the top of **Chapter 1**.

Because the full documentation will be long, you must deliver it **one chapter at a time**.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

Explain:

* what this module is
* who should use it
* what problem it solves
* where it sits in the RawMongo stack

## 2) When to Use It vs Not Use It

Include:

* decision guidance
* common scenarios
* anti-patterns
* nearby alternatives inside RawMongo (if relevant)

Examples:

* use `MongoClient` when you need connection/session lifecycle
* use `Collection` when you need raw CRUD commands
* use `QueryBuilder` when you want fluent query composition
* use `Model` when you want schema-aware document workflows
* use `Schema`/`Migrator` for deployment-time structure changes
* do **not** recommend higher-level abstractions when the code clearly exposes lower-level control instead

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle / flow
* core data structures
* high-level algorithm
* state transitions
* integration points

Depending on the module, integration points may include:

* `MongoClient`
* `Db`
* `Collection`
* `QueryBuilder`
* `Model`
* `Validator`
* `Schema`
* `Migrator`
* `GridFSBucket`
* `ChangeStream`
* `ClientSession`
* connection pool / sockets / auth
* wire protocol / BSON / async iterators
* RawNode service container / provider lifecycle
* cache / Redis / sessions / JWT hooks, only if the code actually uses them

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* expected behavior
* any required setup/imports
* one “raw/native” example if relevant
* one “higher-level/ORM” example if relevant

## 5) API Reference (Exhaustive)

This is the heart of the docs.

For every **public export** in the target module, document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **State changes**
* **Emitted events** (if any)
* **Throws/errors** (if applicable)
* **Resource lifecycle / cleanup**
* **Runtime environment** (Node-only, server-only, RawNode container context, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a top-level table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

For classes, also include:

| Member | Kind | Purpose | Returns | Notes |
| ------ | ---- | ------- | ------- | ----- |

For events, if present:

| Event | Payload | When it fires | Notes |
| ----- | ------- | ------------- | ----- |

For options objects:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

### Public vs internal behavior (required)

If the file contains important internal helpers that explain the public behavior, add a dedicated subsection:

* **Public API**
* **Important internal machinery**
* **Not part of the stable API**

This is especially important for modules like:

* `pool.js`
* `protocol.js`
* `cursor.js`
* `MongoServiceProvider.js`

## 6) Configuration & Options Deep Dive

If the module accepts:

* constructor options
* command options
* operation options
* provider settings
* environment-derived settings
* write/read concerns
* cursor modifiers
* validation rules
* migration blueprint options

Then:

* break down every option
* document defaults and how defaults are computed
* explain precedence rules (e.g. URL query params vs options vs env) **only if the code shows them**
* include recommended presets such as:
  * local/dev
  * production
  * high-throughput
  * low-memory
  * migration/runtime
  * safe/admin

## 7) Recipes (Real-World Patterns)

Provide **at least 8 recipes**, with increasing complexity.

These must be **relevant to the actual module**. Do **not** force irrelevant recipes.

### Choose recipes based on module type

#### If the module is driver/runtime infrastructure (`mongo_client.js`, `pool.js`, `protocol.js`, `auth.js`, `session.js`)
Possible recipes:

* connect once and reuse the client
* choose a default database from the URL
* tune pool size for production
* forward pool errors to app logging
* start a session and run a transaction
* attach a session to commands
* handle graceful shutdown
* inspect/authenticate with SCRAM-SHA-256
* explain request/response correlation
* backpressure or large-message handling
* lazy vs eager decode behavior (if present)

#### If the module is database/collection/cursor oriented (`db.js`, `collection.js`, `cursor.js`, `change_stream.js`, `admin.js`)
Possible recipes:

* minimal CRUD
* find one vs find many
* iterate with `for await...of`
* convert a cursor to an array safely
* paginate / chunk large result sets
* run aggregation pipelines
* create and inspect indexes
* use `findOneAndUpdate` safely
* watch change streams and persist resume tokens
* switch between event-emitter and iterator consumption
* run admin commands safely
* close resources predictably

#### If the module is ORM / builder / validation (`model.js`, `mongo.js`, `builder.js`, `validator.js`)
Possible recipes:

* define a model with defaults and schema
* save vs update document flows
* fluent where clauses
* projection / ordering / pagination
* cache-aware query flows if present
* use `native()` escape hatches if present
* model relationships only if the code actually implements them
* validation failures and recovery
* polymorphic registration if present
* bridge from raw collection to model layer

#### If the module is schema / migration / tooling (`schema.js`, `migrator.js`)
Possible recipes:

* create a collection
* create TTL / compound / unique indexes
* drop or rename structures
* write an idempotent migration
* run pending migrations
* rollback behavior if present
* migration file naming conventions if inferable
* deployment-time safety patterns

#### If the module is GridFS / file storage (`bucket.js`)
Possible recipes:

* upload a file stream
* upload with custom `_id`
* download by `_id`
* download by filename
* rename or delete a file
* list stored files
* handle stream errors and cleanup
* separate file metadata from chunk storage

#### If the module is provider / integration (`MongoServiceProvider.js`)
Possible recipes:

* register the provider
* resolve `mongo`, `db`, `mongo.admin`, `mongo.gridfs`
* eager vs lazy connect
* environment variable precedence
* fail-fast in production
* boot-time cache wiring
* app teardown / close behavior
* safe logging with redacted URLs

### Recipe format (required)

Each recipe must include:

* scenario
* code
* explanation
* gotchas
* best practices

If the module is too small to support 8 truly standalone recipes by itself, use **integration recipes centered on the target module** without drifting into full-package documentation.

## 8) Performance Characteristics & Optimizations

Document:

* what is O(1) / O(n) in real terms, if inferable
* hot paths
* memory considerations
* batch behavior
* buffering / copying / lazy decoding behavior
* caching behavior
* I/O behavior
* recommended usage patterns for speed
* “avoid this” list

Examples of relevant performance topics:

* connection reuse
* wait queue behavior
* lazy BSON deserialize
* batch size and cursor memory
* handle caching on models
* update shape costs
* stream backpressure
* list materialization vs iteration
* filesystem scanning for migrations

## 9) Debugging & Troubleshooting

Include a structured troubleshooting matrix:

| Symptom | Likely cause | How to confirm | Fix |
| ------- | ------------ | -------------- | --- |

Also include:

* common mistakes
* exact or representative error messages when visible in code
* emitted events / logging hooks / observer hooks
* how to inspect internal state safely, if the module exposes it
* how to verify command shapes, session attachment, collection resolution, cache behavior, or provider settings depending on the module

## 10) Security & Safety Notes

Only if relevant to the module.

Possible topics:

* credentials in MongoDB URLs
* redaction and logging safety
* auth handshake guarantees / limitations
* query/update operator injection risks when accepting user input
* raw command execution risks
* admin-only command risks
* file upload / download boundaries
* validation assumptions
* change stream privilege requirements
* unsafe migration patterns
* cleanup on errors

Be specific and deterministic. No vague security filler.

## 11) Compatibility

Document:

* Node.js / server runtime assumptions
* browser support: usually “not applicable” for driver modules unless the code truly is browser-safe
* dependencies on:
  * `node:net`
  * `node:tls`
  * `node:crypto`
  * `node:events`
  * `node:stream`
  * `node:buffer`
  * `fs` / `path`
  * `URL`
  * `Buffer`
* ESM vs runtime assumptions if inferable
* replica set / sharded / standalone constraints if relevant
* RawNode container/provider expectations if relevant
* serverless / edge limitations only if the code makes them obvious

## 12) FAQ

Include **at least 8 direct questions with direct answers**.

Good FAQ topics:

* “Do I need to call `connect()` first?”
* “Does this module mutate my documents/options?”
* “Is this API chainable?”
* “Does it close resources automatically?”
* “Is this safe in transactions?”
* “Does it work without RawNode?”
* “What happens if no DB name is provided?”
* “Is this public API or internal implementation detail?”

Only use questions that make sense for the actual module.

## 13) Reference Appendix

Include as relevant:

* glossary of module-specific terms
* emitted event names
* lifecycle hooks
* state shape snapshots
* internal state fields that are user-relevant
* command shapes
* return object shapes
* option object shapes
* known invariants
* exact defaults
* exact environment variables (for provider/config modules)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every substantive claim must be supported by the provided code behavior.
* Examples must be consistent with the real API.
* Use a warm, confident, motivating tone without hype.
* Use deterministic language:
  * Good: “`insertMany()` assigns `_id` when missing.”
  * Good: “`connect()` also wires `Model` and `Mongo` to the client.”
  * Avoid: “This module probably…”
* Mark uncertainty explicitly when needed:
  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* If a behavior is implemented but clearly labeled as compatibility-only, legacy, shim-like, or internal, say so.

---

# Output Formatting Requirements

* Output a **single Markdown chapter per response**.
* Prefer copy/paste-ready examples.
* Use consistent naming:

  * `client`
  * `db`
  * `collection`
  * `session`
  * `cursor`
  * `pipeline`
  * `filter`
  * `update`
  * `document`
  * `options`
  * `builder`
  * `model`
  * `schema`
  * `migration`
  * `bucket`
  * `provider`

* When an example depends on another RawMongo module, show the smallest necessary stub and explain the dependency clearly.
* When a method returns raw MongoDB command results, say whether the module normalizes them or passes them through.
* When a method returns `this`, call out chainability.
* When the module supports both **async iteration** and **evented** usage, document both.

---

# Now Generate Docs For This Module

**Module name:** `Collection`
**Module path:** `src/rawmongo/driver/collection.js`
**Source code:** (provided below)

```js
'use strict';

// src/rawmongo/driver/collection.js

import BSON  from "#bson";
import { FindCursor, AggregationCursor } from "./cursor.js";
import { ChangeStream } from "./change_stream.js";
import { QueryBuilder } from "../orm/builder.js";

const { ObjectId } = BSON;

/**
 * The main interface for manipulating documents in a collection.
 */
export class Collection {
    constructor(db, name, options = {}) {
        this.db = db;
        this.collectionName = name;
        this.options = options;
    }

    get client() {
        return this.db.client;
    }

    get dbName() {
        return this.db.databaseName;
    }

    /**
     * Helper to execute commands on this collection context.
     */
    async execute(command, options = {}) {
        return this.db.client.executeCommand(this.db.databaseName, command, options);
    }

    // ==========================================
    // CRUD — Read
    // ==========================================

    find(filter = {}, options = {}) {
        return new FindCursor(this.db.client, `${this.db.databaseName}.${this.collectionName}`, filter, options);
    }

    async findOne(filter = {}, options = {}) {
        const cursor = this.find(filter, options).limit(1);
        const result = await cursor.next();
        await cursor.close();
        return result;
    }

    aggregate(pipeline, options = {}) {
        const ns = `${this.db.databaseName}.${this.collectionName}`;
        return new AggregationCursor(this.db.client, ns, pipeline, options);
    }

    async distinct(key, filter = {}, options = {}) {
        const cmd = {
            distinct: this.collectionName,
            key: key,
            query: filter,
            ...options,
        };
        const res = await this.execute(cmd);
        return res.values || [];
    }

    async countDocuments(filter = {}, options = {}) {
        const cmd = {
            count: this.collectionName,
            query: filter,
            ...options,
        };
        const res = await this.execute(cmd);
        return res.n;
    }

    async estimatedDocumentCount(options = {}) {
        // Uses collection metadata rather than a query
        return this.countDocuments({}, options);
    }

    watch(pipeline = [], options = {}) {
        return new ChangeStream(this, pipeline, options);
    }

    // ==========================================
    // CRUD — Insert
    // ==========================================

    async insertOne(doc, options = {}) {
        const res = await this.insertMany([doc], options);
        return {
            acknowledged: res.acknowledged,
            insertedId: res.insertedIds[0],
        };
    }

    async insertMany(docs, options = {}) {
        const preparedDocs = docs.map((doc) => {
            if (doc._id === undefined || doc._id === null) {
                doc._id = new ObjectId();
            }
            return doc;
        });

        const cmd = {
            insert: this.collectionName,
            ordered: options.ordered ?? true,
        };

        const res = await this.execute(cmd, {
            documents: preparedDocs,
            identifier: "documents",
        });

        if (res.ok === 0) throw new Error(res.errmsg);

        const insertedIds = {};
        preparedDocs.forEach((d, i) => (insertedIds[i] = d._id));

        return {
            acknowledged: true,
            insertedCount: res.n,
            insertedIds,
        };
    }

    async bulkWrite(operations, options = {}) {
        const results = {
            insertedCount: 0,
            matchedCount: 0,
            modifiedCount: 0,
            deletedCount: 0,
            upsertedCount: 0,
            upsertedIds: {},
            insertedIds: {},
        };

        const ordered = options.ordered ?? true;

        for (let i = 0; i < operations.length; i++) {
            const op = operations[i];
            try {
                if (op.insertOne) {
                    const res = await this.insertOne(op.insertOne.document);
                    results.insertedCount++;
                    results.insertedIds[i] = res.insertedId;
                } else if (op.updateOne) {
                    const { filter, update, ...opts } = op.updateOne;
                    const res = await this.updateOne(filter, update, opts);
                    results.matchedCount += res.matchedCount;
                    results.modifiedCount += res.modifiedCount;
                    if (res.upsertedId) results.upsertedIds[i] = res.upsertedId;
                } else if (op.updateMany) {
                    const { filter, update, ...opts } = op.updateMany;
                    const res = await this.updateMany(filter, update, opts);
                    results.matchedCount += res.matchedCount;
                    results.modifiedCount += res.modifiedCount;
                } else if (op.deleteOne) {
                    const { filter, ...opts } = op.deleteOne;
                    const res = await this.deleteOne(filter, opts);
                    results.deletedCount += res.deletedCount;
                } else if (op.deleteMany) {
                    const { filter, ...opts } = op.deleteMany;
                    const res = await this.deleteMany(filter, opts);
                    results.deletedCount += res.deletedCount;
                } else if (op.replaceOne) {
                    const { filter, replacement, ...opts } = op.replaceOne;
                    const res = await this.replaceOne(filter, replacement, opts);
                    results.matchedCount += res.matchedCount;
                    results.modifiedCount += res.modifiedCount;
                }
            } catch (err) {
                if (ordered) throw err;
            }
        }
        return results;
    }

    // ==========================================
    // CRUD — Update
    // ==========================================

    async updateOne(filter, update, options = {}) {
        return this._update(filter, update, { ...options, multi: false });
    }

    async updateMany(filter, update, options = {}) {
        return this._update(filter, update, { ...options, multi: true });
    }

    async replaceOne(filter, replacement, options = {}) {
        return this._update(filter, replacement, { ...options, multi: false });
    }

    async _update(filter, update, options) {
        const cmd = {
            update: this.collectionName,
            updates: [
                {
                    q: filter,
                    u: update,
                    upsert: options.upsert || false,
                    multi: options.multi || false,
                },
            ],
            ordered: options.ordered ?? true,
        };

        const res = await this.execute(cmd);

        let upsertedId = null;
        if (res.upserted) {
            upsertedId = res.upserted[0]?._id;
        }

        return {
            acknowledged: true,
            modifiedCount: res.nModified,
            upsertedId,
            upsertedCount: res.upserted ? res.upserted.length : 0,
            matchedCount: res.n,
        };
    }

    async findOneAndReplace(filter, replacement, options = {}) {
        return this.findOneAndUpdate(filter, replacement, options);
    }

    // ==========================================
    // CRUD — Delete
    // ==========================================

    async deleteOne(filter, options = {}) {
        return this._delete(filter, { ...options, limit: 1 });
    }

    async deleteMany(filter, options = {}) {
        return this._delete(filter, { ...options, limit: 0 });
    }

    /**
     * Deprecated: Removes documents from the collection.
     * Use deleteOne or deleteMany instead.
     */
    async remove(filter, options = {}) {
        const limit = options.justOne ? 1 : 0;
        return this._delete(filter, { ...options, limit });
    }

    async findOneAndDelete(filter, options = {}) {
        const { projection, sort, includeResultMetadata, ...extraOptions } = options;

        const cmd = {
            findAndModify: this.collectionName,
            query: filter,
            remove: true,
            sort: sort,
            fields: projection,
        };

        Object.assign(cmd, extraOptions);

        const res = await this.client.executeCommand(this.dbName, cmd);

        if (includeResultMetadata) return res;
        return res.value;
    }

    async _delete(filter, options) {
        const cmd = {
            delete: this.collectionName,
            deletes: [
                {
                    q: filter,
                    limit: options.limit,
                },
            ],
            ordered: options.ordered ?? true,
        };

        const res = await this.execute(cmd);
        return {
            acknowledged: true,
            deletedCount: res.n,
        };
    }

    // ==========================================
    // Indexes
    // ==========================================

    async createIndex(keys, options = {}) {
        return this.db.createIndex(this.collectionName, keys, options);
    }

    async createIndexes(indexSpecs, options = {}) {
        return this.db.createIndexes(this.collectionName, indexSpecs, options);
    }

    async dropIndex(indexName, options = {}) {
        return this.db.dropIndex(this.collectionName, indexName, options);
    }

    /**
     * Hide an index from the query planner.
     */
    async hideIndex(indexName) {
        return this.client.executeCommand(this.dbName, {
            collMod: this.collectionName,
            index: { name: indexName, hidden: true },
        });
    }

    /**
     * Unhide an index.
     */
    async unhideIndex(indexName) {
        return this.client.executeCommand(this.dbName, {
            collMod: this.collectionName,
            index: { name: indexName, hidden: false },
        });
    }

    async dropIndexes(options = {}) {
        return this.db.dropIndexes(this.collectionName, options);
    }

    async listIndexes(options = {}) {
        return this.db.listIndexes(this.collectionName, options);
    }

    async indexInformation(options = {}) {
        return this.db.indexInformation(this.collectionName, options);
    }


    // ==========================================
    // 🔎 Atlas Search Indexes
    // ==========================================

    /**
     * Create a single Atlas Search index.
     * @param {Object} description - The index definition definition.
     * @returns {Promise<string>} The name of the created index.
     */
    async createSearchIndex(description) {
        const result = await this.createSearchIndexes([description]);
        return result[0];
    }

    /**
     * Create multiple Atlas Search indexes.
     * @param {Array<Object>} descriptions - Array of index definitions.
     * @returns {Promise<string[]>} Array of created index names.
     */
    async createSearchIndexes(descriptions) {
        const cmd = {
            createSearchIndexes: this.collectionName,
            indexes: descriptions
        };
        const res = await this.execute(cmd);
        return res.indexesCreated.map(idx => idx.name);
    }

    /**
     * Drop an Atlas Search index.
     * @param {string} name - The name of the index to drop.
     */
    async dropSearchIndex(name) {
        const cmd = {
            dropSearchIndex: this.collectionName,
            name: name
        };
        return this.execute(cmd);
    }

    /**
     * Update an existing Atlas Search index.
     * @param {string} name - The name of the index.
     * @param {Object} definition - The new definition.
     */
    async updateSearchIndex(name, definition) {
        const cmd = {
            updateSearchIndex: this.collectionName,
            name: name,
            definition: definition
        };
        return this.execute(cmd);
    }

    /**
     * List Atlas Search indexes.
     * Uses the $listSearchIndexes aggregation stage.
     */
    async listSearchIndexes(options = {}) {
        return this.aggregate([ { $listSearchIndexes: options } ]).toArray();
    }

    // ==========================================
    // 📊 Size & Statistics (Shell Helpers)
    // ==========================================

    async dataSize() {
        const res = await this.stats();
        return res.size || 0;
    }

    async storageSize() {
        const res = await this.stats();
        return res.storageSize || 0;
    }

    async totalIndexSize() {
        const res = await this.stats();
        return res.totalIndexSize || 0;
    }

    async totalSize() {
        const res = await this.stats();
        return (res.storageSize || 0) + (res.totalIndexSize || 0);
    }

    async renameCollection(newName, dropTarget = false) {
        return this.rename(newName, { dropTarget });
    }

    // ==========================================
    // 🛠️ Management & Validation
    // ==========================================

    async validate(options = {}) {
        const cmd = { validate: this.collectionName, ...options };
        return this.execute(cmd);
    }

    async mapReduce(map, reduce, options = {}) {
        const cmd = {
            mapReduce: this.collectionName,
            map: map.toString(),
            reduce: reduce.toString(),
            ...options,
        };
        return this.execute(cmd);
    }

    explain(verbosity = "queryPlanner") {
        const self = this;
        return {
            async find(filter, options) {
                const cursor = self.find(filter, options);
                return cursor.explain(verbosity);
            },
            async aggregate(pipeline, options) {
                const cursor = self.aggregate(pipeline, options);
                return cursor.explain(verbosity);
            },
            async count(filter, options) {
                const cmd = { count: self.collectionName, query: filter, ...options };
                return self.execute({ explain: cmd, verbosity });
            },
        };
    }

    // ==========================================
    // 🧩 Sharding (Stubs/Passthroughs)
    // ==========================================

    async getShardDistribution() {
        const stats = await this.stats();
        if (!stats.shards) return "Collection is not sharded.";
        return stats.shards;
    }

    async getShardVersion() {
        return this.client.executeCommand("admin", {
            getShardVersion: `${this.dbName}.${this.collectionName}`,
        });
    }

    /**
     * Calculate metrics regarding the shard key.
     */
    async analyzeShardKey(key) {
        return this.client.executeCommand("admin", {
            analyzeShardKey: `${this.dbName}.${this.collectionName}`,
            key: key,
        });
    }

    /**
     * Configure query analyzer.
     */
    async configureQueryAnalyzer(options) {
        return this.client.executeCommand("admin", {
            configureQueryAnalyzer: `${this.dbName}.${this.collectionName}`,
            ...options,
        });
    }

    /**
     * Latency statistics for the collection.
     */
    async latencyStats(options = {}) {
        return this.aggregate([{ $collStats: { latencyStats: options } }]).toArray();
    }

    // ==========================================
    // 🏗️ Legacy Bulk API Adapters
    // ==========================================

    initializeOrderedBulkOp() {
        return new LegacyBulkBuilder(this, true);
    }

    initializeUnorderedBulkOp() {
        return new LegacyBulkBuilder(this, false);
    }

    // ==========================================
    // 📇 Index Management (Aliases & Missing)
    // ==========================================

    async getIndexes() {
        return this.listIndexes();
    }

    async reIndex(options = {}) {
        const cmd = { reIndex: this.collectionName, ...options };
        return this.execute(cmd);
    }

    // ==========================================
    // Utilities
    // ==========================================

    async stats(options = {}) {
        return this.execute({ collStats: this.collectionName, scale: options.scale || 1 });
    }

    async isCapped(options = {}) {
        const stats = await this.stats(options);
        return !!stats.capped;
    }

    async rename(newName, options = {}) {
        return this.db.renameCollection(this.collectionName, newName, options);
    }

    async drop(options = {}) {
        return this.db.dropCollection(this.collectionName, options);
    }

    table() {
        return new QueryBuilder(this);
    }

    query() {
        return this.table();
    }

    // ==========================================
    // Specialized Reads (Atomic Operations)
    // ==========================================

    async findOneAndUpdate(filter, update, options = {}) {
        const { returnDocument, projection, sort, upsert, includeResultMetadata, ...otherOptions } = options;

        const cmd = {
            findAndModify: this.collectionName,
            query: filter,
            update: update,
            new: returnDocument === "after",
            upsert: !!upsert,
            sort: sort,
            fields: projection,
        };

        Object.assign(cmd, otherOptions);

        const res = await this.client.executeCommand(this.dbName, cmd);

        if (!res || res.ok === 0) {
            if (res && res.errmsg) throw new Error(res.errmsg);
        }

        if (includeResultMetadata) return res;
        return res.value;
    }

    // ==========================================
    // 🏚️ Legacy / Raw Methods
    // ==========================================

    async count(filter = {}, options = {}) {
        if (Object.keys(filter).length === 0) {
            return this.estimatedDocumentCount(options);
        }
        return this.countDocuments(filter, options);
    }

    async findAndModify(options = {}) {
        const cmd = {
            findAndModify: this.collectionName,
            ...options,
        };
        const res = await this.execute(cmd);
        if (res.ok === 0) throw new Error(res.errmsg);
        return res;
    }

    // ==========================================
    // 🆒 Cool Helper Methods
    // ==========================================

    async findById(id, options = {}) {
        const _id = typeof id === "string" && ObjectId.isValid(id) ? new ObjectId(id) : id;
        return this.findOne({ _id }, options);
    }

    async findBy(field, value, options = {}) {
        return this.findOne({ [field]: value }, options);
    }

    async findAllBy(field, value, options = {}) {
        return this.find({ [field]: value }, options).toArray();
    }

    async findByEmail(email, options = {}) {
        return this.findOne({ email }, options);
    }

    async findByUsername(username, options = {}) {
        return this.findOne({ username }, options);
    }

    async exists(filter = {}) {
        const count = await this.countDocuments(filter, { limit: 1 });
        return count > 0;
    }

    async pluck(field, filter = {}) {
        const cursor = this.find(filter).project({ [field]: 1 });
        const results = await cursor.toArray();
        return results.map((doc) => {
            return field.split(".").reduce((obj, key) => obj?.[key], doc);
        });
    }

    async random(size = 1) {
        return this.aggregate([{ $sample: { size } }]).toArray();
    }

    async upsert(filter, update, options = {}) {
        return this.updateOne(filter, { $set: update }, { ...options, upsert: true });
    }

    async latest(limit = 1) {
        return this.find().sort({ _id: -1 }).limit(limit).toArray();
    }

    async oldest(limit = 1) {
        return this.find().sort({ _id: 1 }).limit(limit).toArray();
    }

    async chunk(size, callback) {
        const cursor = this.find();
        let batch = [];

        for await (const doc of cursor) {
            batch.push(doc);

            if (batch.length === size) {
                const result = await callback(batch);
                if (result === false) {
                    await cursor.close();
                    return;
                }
                batch = [];
            }
        }

        if (batch.length > 0) {
            await callback(batch);
        }
    }
}

/**
 * Legacy Bulk API Builder.
 * Mimics the behavior of initializeOrderedBulkOp / initializeUnorderedBulkOp.
 */
class LegacyBulkBuilder {
    constructor(collection, ordered) {
        this.collection = collection;
        this.ordered = ordered;
        this.operations = [];
    }

    insert(doc) {
        this.operations.push({ insertOne: { document: doc } });
        return this; // Chainable
    }

    find(query) {
        return new LegacyBulkFind(this, query);
    }

    async execute(options = {}) {
        if (this.operations.length === 0) {
            return {
                ok: 1,
                nInserted: 0,
                nUpserted: 0,
                nMatched: 0,
                nModified: 0,
                nRemoved: 0,
            };
        }
        return this.collection.bulkWrite(this.operations, {
            ordered: this.ordered,
            ...options,
        });
    }
}

/**
 * Fluent Helper for Bulk Find Operations.
 * Handles state modifiers (upsert, hint) before the final action.
 */
class LegacyBulkFind {
    constructor(builder, filter) {
        this.builder = builder;
        this.filter = filter;
        this.options = {}; // Store modifiers here (upsert, hint, etc.)
    }

    upsert() {
        this.options.upsert = true;
        return this;
    }

    hint(hintSpec) {
        this.options.hint = hintSpec;
        return this;
    }

    collation(spec) {
        this.options.collation = spec;
        return this;
    }

    arrayFilters(filters) {
        this.options.arrayFilters = filters;
        return this;
    }

    update(updateMods) {
        return this._addOp("updateMany", { update: updateMods });
    }

    updateOne(updateMods) {
        return this._addOp("updateOne", { update: updateMods });
    }

    replaceOne(replacement) {
        return this._addOp("replaceOne", { replacement: replacement });
    }

    remove() {
        return this._addOp("deleteMany", {});
    }

    removeOne() {
        return this._addOp("deleteOne", {});
    }

    _addOp(type, payload) {
        const op = {
            [type]: {
                filter: this.filter,
                ...payload,
                ...this.options,
            },
        };
        this.builder.operations.push(op);
        return this.builder;
    }
}

```


# Dependencies (internal)

1. Cursor: src/rawmongo/driver/cursor.js

```js
'use strict';

// src/rawmongo/driver/cursor.js

import { EventEmitter } from 'node:events';
import BSON from '#bson';

const { ObjectId } = BSON;

/**
 * Base class for all cursors (Find, Aggregation).
 * Implements AsyncIterator, batch management, and functional streams.
 */
class AbstractCursor extends EventEmitter {
  constructor(client, namespace, command, options = {}) {
    super();
    this.client = client;
    this.namespace = namespace;
    this.initCommand = command;
    this.options = options;
    
    this.id = null;
    this.batch = [];
    this._batchIndex = 0;

    this.isClosed = false;
    this.executed = false;
    this._transform = null;
        // Scratch slab for iovec->contiguous merges during lazy BSON deserialize.
    // Safe because we only use it for immediate BSON.deserialize calls.
    this._bsonSlab = null;
    this._bsonSlabOffset = 0;

  }

  // ==========================================
  // ✅ FIX: The Missing Iterator Protocol
  // ==========================================

  async *[Symbol.asyncIterator]() {
    while (await this.hasNext()) {
      yield await this.next();
    }
  }

  async toArray() {
    const results = [];
    // We use the iterator we just defined above
    for await (const doc of this) {
      results.push(doc);
    }
    return results;
  }

  async forEach(fn) {
    for await (const doc of this) {
      await fn(doc);
    }
  }

  map(fn) {
    this._transform = fn;
    return this;
  }

  // ==========================================
  // Execution Logic
  // ==========================================

  async next() {
    if (!this.executed) await this._initialize();

    while (this._batchIndex >= this.batch.length) {
      if (this.isClosed) return null;

      await this._getMore();

      if (this._batchIndex >= this.batch.length) {
        if (!this.id || this.id.toString() === '0') {
          this.isClosed = true;
          return null;
        }
      }
    }

    let doc = this.batch[this._batchIndex++];

    // Help GC on huge batches by dropping the array once consumed.
    if (this._batchIndex >= this.batch.length) {
      this.batch = [];
      this._batchIndex = 0;
    }

    // Lazy BSON parse: cursor batches may be Buffer[] when lazyDocuments is enabled.
       // Lazy BSON parse: cursor batches may be Buffer[] or iovec views when lazyDocuments is enabled.
    if (Buffer.isBuffer(doc)) {
      doc = BSON.deserialize(doc);
    } else if (doc && doc.__iovec === 1) {
      doc = BSON.deserialize(this._coalesceIovec(doc));
    }

    return this._transform ? this._transform(doc) : doc;

  }


    _coalesceIovec(iovec) {
    const size = iovec.length >>> 0;
    if (size === 0) return Buffer.allocUnsafe(0);

    const MAX_SLAB_BYTES = 256 * 1024;
    if (size > MAX_SLAB_BYTES) {
      const out = Buffer.allocUnsafe(size);
      let o = 0;
      for (const part of iovec.parts) {
        part.copy(out, o);
        o += part.length;
      }
      return out;
    }

    let slab = this._bsonSlab;
    let off = this._bsonSlabOffset | 0;

    if (!slab || off + size > slab.length) {
      const slabSize = size > (64 * 1024) ? size : (64 * 1024);
      slab = Buffer.allocUnsafe(slabSize);
      this._bsonSlab = slab;
      off = 0;
    }

    const out = slab.subarray(off, off + size);
    this._bsonSlabOffset = off + size;

    let o = 0;
    for (const part of iovec.parts) {
      part.copy(out, o);
      o += part.length;
    }
    return out;
  }



   async hasNext() {
    if (!this.executed) await this._initialize();

    if (this._batchIndex < this.batch.length) return true;

    if (!this.isClosed && this.id && this.id.toString() !== '0') {
      await this._getMore();
      return this._batchIndex < this.batch.length;
    }

    return false;
  }


  // ==========================================
  // Internal Command Handling
  // ==========================================

  async _initialize() {
    if (this.executed) return;
    this.executed = true;

    const dotIndex = this.namespace.indexOf('.');
    const dbName = this.namespace.slice(0, dotIndex);
    
    // Determine command based on subclass
    let cmd = this.initCommand;
    if (this instanceof FindCursor) cmd = this._buildFindCommand();
    else if (this instanceof AggregationCursor) cmd = this._buildAggCommand();

    //const response = await this.client.executeCommand(dbName, cmd, this.options);
        const execOptions =
      this.options && typeof this.options === 'object'
        ? { ...this.options, lazyDocuments: true }
        : { lazyDocuments: true };

    const response = await this.client.executeCommand(dbName, cmd, execOptions);


    if (response.ok === 0) throw new Error(response.errmsg);

    const cursorData = response.cursor;
    this.id = cursorData.id;
    this.batch = cursorData.firstBatch || [];
    this._batchIndex = 0;


    if (!this.id || this.id.toString() === '0') {
      this.isClosed = true;
    }
  }

  async _getMore() {
    if (this.isClosed || !this.id || this.id.toString() === '0') return;

    const dotIndex = this.namespace.indexOf('.');
    const dbName = this.namespace.slice(0, dotIndex);
    const collName = this.namespace.slice(dotIndex + 1);
    
    const cmd = {
      getMore: this.id,
      collection: collName,
      batchSize: this.options.batchSize || 1000
    };

    //const response = await this.client.executeCommand(dbName, cmd);
        const execOptions =
      this.options && typeof this.options === 'object'
        ? { ...this.options, lazyDocuments: true }
        : { lazyDocuments: true };

    const response = await this.client.executeCommand(dbName, cmd, execOptions);

    
    if (response.ok === 0) throw new Error(response.errmsg);

    const cursorData = response.cursor;
    this.id = cursorData.id;
       const newBatch = cursorData.nextBatch || [];

    this.batch = newBatch;
    this._batchIndex = 0;


    if (this.id.toString() === '0') {
      this.isClosed = true;
    }
  }

  async close() {
    this.isClosed = true;
    if (this.id && this.id.toString() !== '0') {
      const dotIndex = this.namespace.indexOf('.');
      const dbName = this.namespace.slice(0, dotIndex);
      const collName = this.namespace.slice(dotIndex + 1);
      try {
        await this.client.executeCommand(dbName, {
          killCursors: collName,
          cursors: [this.id]
        });
      } catch (e) { /* Ignore */ }
    }
  }

  rewind() {
    if (this.isClosed) throw new Error('Cursor is closed');
    this.executed = false;
    this.id = null;
    this.batch = [];
    this._batchIndex = 0;

    return this;
  }

  // ==========================================
  // Shared Modifiers & Status
  // ==========================================

  batchSize(n) { this.options.batchSize = n; return this; }
  maxTimeMS(ms) { this.options.maxTimeMS = ms; return this; }
  comment(text) { this.options.comment = text; return this; }
  collation(spec) { this.options.collation = spec; return this; }
  hint(spec) { this.options.hint = spec; return this; }
  
  readConcern(level) {
    this.options.readConcern = typeof level === 'string' ? { level } : level;
    return this;
  }
  
  readPref(mode, tags) {
    this.options.readPreference = { mode, tags };
    return this;
  }

  isClosed() { return this.isClosed; }
  isExhausted() { return this.isClosed && (this.batch.length - this._batchIndex) === 0; }
  objsLeftInBatch() { return this.batch.length - this._batchIndex; }


  async itcount() {
    let count = 0;
    while (await this.next()) {
      count++;
    }
    return count;
  }
}

/**
 * Specialized cursor for find() operations.
 */
export class FindCursor extends AbstractCursor {
  constructor(client, namespace, filter, options = {}) {
    super(client, namespace, null, options);
    this.filter = filter;
    this.modifiers = {}; 
  }

  clone() {
    const clone = new FindCursor(this.client, this.namespace, this.filter, { ...this.options });
    clone.modifiers = { ...this.modifiers };
    return clone;
  }

  // --- Modifiers ---
  limit(num) { this.modifiers.limit = num; return this; }
  sort(spec) { this.modifiers.sort = spec; return this; }
  skip(num) { this.modifiers.skip = num; return this; }
  project(spec) { this.modifiers.projection = spec; return this; }
  allowDiskUse(bool) { this.modifiers.allowDiskUse = bool; return this; }
  min(bounds) { this.modifiers.min = bounds; return this; }
  max(bounds) { this.modifiers.max = bounds; return this; }
  returnKey(bool = true) { this.modifiers.returnKey = bool; return this; }
  showRecordId(bool = true) { this.modifiers.showRecordId = bool; return this; }
  
  tailable(awaitData = true) {
    this.options.tailable = true;
    if (awaitData) this.options.awaitData = true;
    return this;
  }

  // --- Count ---
  async count(applySkipLimit = false) {
    const dotIndex = this.namespace.indexOf('.');
    const dbName = this.namespace.slice(0, dotIndex);
    const collName = this.namespace.slice(dotIndex + 1);

    const cmd = {
      count: collName,
      query: this.filter,
      ...this.options
    };

    if (applySkipLimit) {
      if (this.modifiers.limit) cmd.limit = this.modifiers.limit;
      if (this.modifiers.skip) cmd.skip = this.modifiers.skip;
    }

    const res = await this.client.executeCommand(dbName, cmd);
    return res.n;
  }

  async size() { return this.count(true); }

  // --- Builder ---
  _buildFindCommand() {
    const dotIndex = this.namespace.indexOf('.');
    const collName = this.namespace.slice(dotIndex + 1);
    const { session, ...commandOptions } = this.options;

    return {
      find: collName,
      filter: this.filter,
      ...this.modifiers,
      ...commandOptions
    };
  }
}

/**
 * Specialized cursor for aggregate() operations.
 */
export class AggregationCursor extends AbstractCursor {
  constructor(client, namespace, pipeline = [], options = {}) {
    super(client, namespace, null, options);
    this.pipeline = pipeline;
  }

  clone() {
    return new AggregationCursor(this.client, this.namespace, [...this.pipeline], { ...this.options });
  }

  allowDiskUse(bool) {
    this.options.allowDiskUse = bool;
    return this;
  }

  _buildAggCommand() {
    const dotIndex = this.namespace.indexOf('.');
    const collName = this.namespace.slice(dotIndex + 1);
    const { session, noCursorTimeout, ...cmdOptions } = this.options;

    return {
      aggregate: collName,
      pipeline: this.pipeline,
      cursor: { batchSize: cmdOptions.batchSize || 1000 },
      ...cmdOptions
    };
  }
}
```

2. ChangeStream: src/rawmongo/driver/change_stream.js

```js
'use strict';

// src/rawmongo/driver/change_stream.js

import { EventEmitter } from 'node:events';

/**
 * ChangeStream
 * * Supports two consumption modes:
 * 1. Event Emitter: stream.on('change', fn)
 * 2. Async Iterator: await stream.next() or for await (const change of stream)
 */
export class ChangeStream extends EventEmitter {
  /**
   * @param {MongoClient|Db|Collection} parent 
   * @param {Array} pipeline 
   * @param {Object} options 
   */
  constructor(parent, pipeline = [], options = {}) {
    super();
    this.parent = parent;
    this.pipeline = pipeline;
    this.options = options;
    this.cursor = null;
    this.isClosed = false;
    this.resumeToken = options.resumeAfter || options.startAfter || null;
    
    // If user adds a listener immediately, start streaming automatically
    this.on('newListener', (event) => {
      if (event === 'change' && !this.cursor) {
        this._initCursor().then(() => this._streamEvents());
      }
    });
  }

  /**
   * Initialize the underlying AggregationCursor based on parent type.
   */
  async _initCursor() {
    if (this.cursor) return;

    const finalPipeline = [
      { $changeStream: { fullDocument: this.options.fullDocument || 'default' } },
      ...this.pipeline
    ];

    if (this.resumeToken) {
      finalPipeline[0].$changeStream.resumeAfter = this.resumeToken;
    }

    // 1. Determine Scope & Execute Aggregate
    // Parent is Collection
    if (this.parent.collectionName && this.parent.db) {
       this.cursor = this.parent.aggregate(finalPipeline, this.options);
    } 
    // Parent is Db
    else if (this.parent.databaseName && this.parent.client) {
       // Db watch: run aggregate on the DB but with '1' (or collection name ignored for $changeStream on DB)
       // Usually run command { aggregate: 1, ... }
       // We can use the Db.aggregate helper if it exists, or manually build cursor
       // We'll reuse the infrastructure by making a dummy "Db level" aggregation
       // Ideally, Db.aggregate() should be added, but we can hack it via a temporary collection object 
       // or calling client directly.
       // Easiest: Use a raw cursor on the DB.
       const ns = `${this.parent.databaseName}.$cmd`; // Logic specific to DB-level
       // Actually, for DB watch, we execute aggregate on non-existent collection or literally '1'
       // But our AggregationCursor expects a namespace.
       // Let's rely on the fact that drivers usually execute this on the DB with { aggregate: 1 }
       // We will construct the AggregationCursor manually here.
       
       const AggregationCursor = (await import('./cursor.js')).AggregationCursor;
       this.cursor = new AggregationCursor(this.parent.client, `${this.parent.databaseName}.1`, finalPipeline, {
         ...this.options,
         aggregate: 1 // Override the command field to be integer 1
       });
    }
    // Parent is MongoClient
    else if (this.parent.connect) {
       // Cluster watch: Run on 'admin' DB with { aggregate: 1, ... $changeStream: { allChangesForCluster: true } }
       finalPipeline[0].$changeStream.allChangesForCluster = true;
       const AggregationCursor = (await import('./cursor.js')).AggregationCursor;
       this.cursor = new AggregationCursor(this.parent, 'admin.1', finalPipeline, {
         ...this.options,
         aggregate: 1
       });
    }
  }

  // ==========================================
  // Iterator API (next, hasNext)
  // ==========================================

  async next() {
    if (!this.cursor) await this._initCursor();
    
    const change = await this.cursor.next();
    if (change && change._id) {
      this.resumeToken = change._id;
    }
    return change;
  }

  async hasNext() {
    if (!this.cursor) await this._initCursor();
    return this.cursor.hasNext();
  }

  async *[Symbol.asyncIterator]() {
    if (!this.cursor) await this._initCursor();
    while (await this.hasNext()) {
      yield await this.next();
    }
  }

  // ==========================================
  // Event Emitter Internals
  // ==========================================

  async _streamEvents() {
    if (this.isClosed) return;
    try {
      while (!this.isClosed && await this.hasNext()) {
        const change = await this.next();
        if (change) this.emit('change', change);
      }
    } catch (err) {
      if (!this.isClosed) this.emit('error', err);
    }
  }

  async close() {
    this.isClosed = true;
    if (this.cursor) await this.cursor.close();
    this.emit('close');
  }
}
```


3. Builder: src/rawmongo/orm/builder.js

```js
'use strict';


// src/rawmongo/orm/builder.js

import BSON from "#bson";
import { createHash } from "node:crypto";

const { ObjectId } = BSON;
// For cache key generation 

export class QueryBuilder {
    /**
     * @param {Collection} collection
     * @param {Class} modelClass
     * @param {RawNodeCache} cache - Injected Cache Instance
     */
    constructor(collection, modelClass = null, cache = null) {
        this.collection = collection;
        this.modelClass = modelClass;
        this.cacheEngine = cache; 

        this._filter = {};
        this._options = {};
        this._pipeline = [];
        this._isAggregation = false;

        this._cacheTTL = 0;
    }

    project(spec) {
        this._options.projection = spec;
        return this;
    }

    // ==========================================
    // ⚙️ Native Modifiers
    // ==========================================

    hint(indexSpec) {
        this._options.hint = indexSpec;
        return this;
    }

    collation(spec) {
        this._options.collation = spec;
        return this;
    }

    comment(text) {
        this._options.comment = text;
        return this;
    }

    maxTimeMS(ms) {
        this._options.maxTimeMS = ms;
        return this;
    }

    readConcern(level) {
        this._options.readConcern = { level };
        return this;
    }

    async explain(verbosity = "queryPlanner") {
        if (!this.collection) throw new Error("QueryBuilder: Collection not set.");
        const { filter, options } = this.build(); // Note: build() is implicit in get(), but helpful here if separated

        if (this._isAggregation) {
            const pipeline = [{ $match: this._filter }, ...this._pipeline];
            return this.collection.aggregate(pipeline, options).explain(verbosity);
        }
        return this.collection.find(this._filter, this._options).explain(verbosity);
    }

    cache(seconds) {
        this._cacheTTL = seconds;
        return this;
    }

    // ==========================================
    // Retrieving Results (Cache Aware)
    // ==========================================

    async get() {
        // 1. Define the actual DB Query logic
        const performQuery = async () => {
            if (this._isAggregation) {
                const pipeline = [{ $match: this._filter }, ...this._pipeline];
                if (this._options.sort) pipeline.push({ $sort: this._options.sort });
                if (this._options.skip) pipeline.push({ $skip: this._options.skip });
                if (this._options.limit) pipeline.push({ $limit: this._options.limit });
                if (this._options.projection) pipeline.push({ $project: this._options.projection });

                return await this.collection.aggregate(pipeline).toArray();
            } else {
                return await this.collection.find(this._filter, this._options).toArray();
            }
        };

        let rawResults;
        // 2. Intercept with Cache (if enabled)
        if (this._cacheTTL > 0 && this.cacheEngine) {
            const key = this._generateCacheKey();
            rawResults = await this.cacheEngine.getOrFetch(key, performQuery, this._cacheTTL);
        } else {
            rawResults = await performQuery();
        }

        // 3. Hydrate Models
               // 3. Hydrate Models (fast path uses Model._hydrateMany if present)
        if (this.modelClass && Array.isArray(rawResults)) {
            const MC = this.modelClass;
            if (typeof MC._hydrateMany === "function") return MC._hydrateMany(rawResults);
            return rawResults.map((doc) => new MC(doc));
        }

        return rawResults;

    }

    async first() {
        this.limit(1);
        const results = await this.get();
        return results[0] || null;
    }

    async firstOrFail() {
        const doc = await this.first();
        if (!doc) throw new Error("DocumentNotFound");
        return doc;
    }

    async find(id) {
        const _id = typeof id === "string" && ObjectId.isValid(id) ? new ObjectId(id) : id;
        return this.where("_id", _id).first();
    }

     async value(column) {
        this.select(column);
        const doc = await this.first();
        if (!doc) return null;
        return typeof doc.get === "function" ? doc.get(column) : doc[column];
    }

    async pluck(column) {
        this.select(column);
        const docs = await this.get();
        if (!docs || docs.length === 0) return [];

        const useGetter = docs[0] && typeof docs[0].get === "function";
        const out = new Array(docs.length);

        for (let i = 0; i < docs.length; i++) {
            const d = docs[i];
            out[i] = useGetter ? d.get(column) : d[column];
        }

        return out;
    }


    async count() {
        return this.collection.countDocuments(this._filter);
    }

    async exists() {
        const doc = await this.first();
        return !!doc;
    }

    async doesntExist() {
        return !(await this.exists());
    }

    // ==========================================
    // Selects (Projection)
    // ==========================================

       select(...columns) {
        if (!this._options.projection) this._options.projection = {};

        for (let i = 0; i < columns.length; i++) {
            const col = columns[i];
            if (Array.isArray(col)) {
                for (let j = 0; j < col.length; j++) {
                    this._options.projection[col[j]] = 1;
                }
            } else {
                this._options.projection[col] = 1;
            }
        }

        return this;
    }


    addSelect(...columns) {
        return this.select(...columns);
    }

        // ==========================================
    // Where Clauses
    // ==========================================

    _applyOpInto(filter, column, op, value) {
        const cur = filter[column];
        if (!cur || typeof cur !== "object" || Array.isArray(cur)) {
            filter[column] = { [op]: value };
            return;
        }
        cur[op] = value;
    }

    _applyOp(column, op, value) {
        this._applyOpInto(this._filter, column, op, value);
    }

    _whereInto(filter, column, operator, value, argc) {
        // Handle object: where({ age: 18 })
        if (column && typeof column === "object" && !Array.isArray(column)) {
            for (const key in column) {
                // Preserve behavior: object form implies '='
                this._whereInto(filter, key, column[key], null, 2);
            }
            return;
        }

        // Handle 2 args: where('age', 18) -> '='
        // (Fixes the old bug where 3-arg calls with value=null were mis-parsed.)
        if (argc === 2) {
            value = operator;
            operator = "=";
        }

        // 🪄 AUTO-CAST FIX: If field is '_id' and value is a 24-char string, cast to ObjectId
        if (column === "_id" && typeof value === "string" && value.length === 24) {
            value = new ObjectId(value);
        }

        switch (operator) {
            case "=":
                filter[column] = value;
                break;
            case "!=":
            case "<>":
                filter[column] = { $ne: value };
                break;
            case ">":
                this._applyOpInto(filter, column, "$gt", value);
                break;
            case ">=":
                this._applyOpInto(filter, column, "$gte", value);
                break;
            case "<":
                this._applyOpInto(filter, column, "$lt", value);
                break;
            case "<=":
                this._applyOpInto(filter, column, "$lte", value);
                break;
            case "like": {
                const pattern = "^" + String(value).replace(/%/g, ".*") + "$";
                filter[column] = { $regex: new RegExp(pattern, "i") };
                break;
            }
            default:
                filter[column] = value;
        }
    }

    where(column, operator = null, value = null) {
        this._whereInto(this._filter, column, operator, value, arguments.length);
        return this;
    }

    orWhere(column, operator = null, value = null) {
        const newCondition = {};
        this._whereInto(newCondition, column, operator, value, arguments.length);

        const existingOr = this._filter.$or;
        if (existingOr) {
            existingOr.push(newCondition);
            return this;
        }

        // Convert current filter into an $or clause (only if it's non-empty).
        let hasAny = false;
        for (const k in this._filter) {
            hasAny = true;
            break;
        }

        if (!hasAny) {
            this._filter.$or = [newCondition];
            return this;
        }

        const prev = this._filter;
        this._filter = { $or: [prev, newCondition] };
        return this;
    }

    whereIn(column, values) {
        if (column === "_id" && Array.isArray(values)) {
            // Only allocate if we actually need to cast something.
            let needsCast = false;
            for (let i = 0; i < values.length; i++) {
                const v = values[i];
                if (typeof v === "string" && v.length === 24) {
                    needsCast = true;
                    break;
                }
            }
            if (needsCast) {
                const out = new Array(values.length);
                for (let i = 0; i < values.length; i++) {
                    const v = values[i];
                    out[i] = typeof v === "string" && v.length === 24 ? new ObjectId(v) : v;
                }
                values = out;
            }
        }

        this._filter[column] = { $in: values };
        return this;
    }

    whereNotIn(column, values) {
        if (column === "_id" && Array.isArray(values)) {
            let needsCast = false;
            for (let i = 0; i < values.length; i++) {
                const v = values[i];
                if (typeof v === "string" && v.length === 24) {
                    needsCast = true;
                    break;
                }
            }
            if (needsCast) {
                const out = new Array(values.length);
                for (let i = 0; i < values.length; i++) {
                    const v = values[i];
                    out[i] = typeof v === "string" && v.length === 24 ? new ObjectId(v) : v;
                }
                values = out;
            }
        }

        this._filter[column] = { $nin: values };
        return this;
    }

    whereNull(column) {
        this._filter[column] = null;
        return this;
    }

    whereNotNull(column) {
        this._filter[column] = { $ne: null };
        return this;
    }

    whereBetween(column, [min, max]) {
        this._filter[column] = { $gte: min, $lte: max };
        return this;
    }

 


    // ==========================================
    // Joins (Aggregation)
    // ==========================================

    join(table, localField, operator = "=", foreignField) {
        this._isAggregation = true;
        this._pipeline.push({
            $lookup: {
                from: table,
                localField: localField,
                foreignField: foreignField || localField,
                as: table,
            },
        });
        return this;
    }

    leftJoin(table, localField, operator, foreignField) {
        return this.join(table, localField, operator, foreignField);
    }

    // ==========================================
    // Ordering, Limit, Offset
    // ==========================================

    orderBy(column, direction = "asc") {
        if (!this._options.sort) this._options.sort = {};
        this._options.sort[column] = direction === "desc" || direction === -1 ? -1 : 1;
        return this;
    }

    latest(column = "createdAt") {
        return this.orderBy(column, "desc");
    }

    oldest(column = "createdAt") {
        return this.orderBy(column, "asc");
    }

    inRandomOrder() {
        this._isAggregation = true;
        this._pipeline.push({ $sample: { size: this._options.limit || 100 } });
        return this;
    }

    skip(value) {
        this._options.skip = value;
        return this;
    }

    offset(value) {
        return this.skip(value);
    }

    take(value) {
        this._options.limit = value;
        return this;
    }

    limit(value) {
        return this.take(value);
    }

    // ==========================================
    // Write Operations
    // ==========================================

    async insert(data) {
        if (Array.isArray(data)) return this.collection.insertMany(data);
        return this.collection.insertOne(data);
    }

    async update(data) {
        return this.collection.updateMany(this._filter, { $set: data });
    }

    async delete() {
        return this.collection.deleteMany(this._filter);
    }

    async increment(column, amount = 1) {
        return this.collection.updateMany(this._filter, { $inc: { [column]: amount } });
    }

    async decrement(column, amount = 1) {
        return this.increment(column, -amount);
    }

    // ==========================================
    // Advanced Retrieval (Pagination & Chunking)
    // ==========================================

    async paginate(perPage = 15, page = 1) {
        const total = await this.collection.countDocuments(this._filter);
        const skip = (page - 1) * perPage;
        
        // Use skip/limit without modifying the main builder instance state permanently
        const results = await this.collection.find(this._filter, { 
            ...this._options, 
            skip, 
            limit: perPage 
        }).toArray();

        // Hydrate
        const data = (this.modelClass) 
            ? results.map(d => new this.modelClass(d)) 
            : results;

        return {
            data: data,
            meta: {
                total: total,
                per_page: perPage,
                current_page: page,
                last_page: Math.ceil(total / perPage),
                from: skip + 1,
                to: skip + data.length,
            },
        };
    }

    async chunk(count, callback) {
        const cursor = this.collection.find(this._filter, this._options);
        let batch = [];

        for await (const doc of cursor) {
            batch.push(this.modelClass ? new this.modelClass(doc) : doc);
            if (batch.length === count) {
                const result = await callback(batch);
                if (result === false) {
                    await cursor.close();
                    return;
                }
                batch = [];
            }
        }
        if (batch.length > 0) {
            await callback(batch);
        }
    }

    async *lazy() {
        const cursor = this.collection.find(this._filter, this._options);
        for await (const doc of cursor) {
            yield this.modelClass ? new this.modelClass(doc) : doc;
        }
    }

    async chunkById(count, callback) {
        let lastId = null;
        this.orderBy("_id", "asc");
        this.limit(count);

        while (true) {
            if (lastId) {
                this.where("_id", ">", lastId);
            }

            const results = await this.get();
            if (results.length === 0) break;

            const shouldContinue = await callback(results);
            if (shouldContinue === false) break;

            lastId = results[results.length - 1]._id;
            if (results.length < count) break;
        }
    }

    // ==========================================
    // Passthrough
    // ==========================================

    async findOneAndUpdate(arg1, arg2, arg3) {
        let result;
        if (arg3 !== undefined) {
            result = await this.collection.findOneAndUpdate(arg1, arg2, arg3);
        } else if (arg2 !== undefined) {
            const isOptions = arg2.returnDocument || arg2.upsert || arg2.sort || arg2.projection;
            if (isOptions) {
                result = await this.collection.findOneAndUpdate(this._filter, arg1, arg2);
            } else {
                result = await this.collection.findOneAndUpdate(arg1, arg2, {});
            }
        } else {
            result = await this.collection.findOneAndUpdate(this._filter, arg1, {});
        }

        if (result && this.modelClass) {
            return new this.modelClass(result);
        }
        return result;
    }

    async findOneAndDelete(arg1, arg2) {
        let result;
        if (arg2 !== undefined) {
            result = await this.collection.findOneAndDelete(arg1, arg2);
        } else if (arg1 && (arg1.sort || arg1.projection || arg1.maxTimeMS)) {
            result = await this.collection.findOneAndDelete(this._filter, arg1);
        } else if (Object.keys(this._filter).length > 0) {
            result = await this.collection.findOneAndDelete(this._filter, arg1 || {});
        } else {
            result = await this.collection.findOneAndDelete(arg1 || {}, {});
        }

        if (result && this.modelClass) {
            return new this.modelClass(result);
        }
        return result;
    }

    // ==========================================
    // Debugging
    // ==========================================

    dd() {
        this.dump();
        process.exit(1);
    }

    dump() {
        console.log("--- Query Builder Dump ---");
        console.log("Filter:", JSON.stringify(this._filter, null, 2));
        if (this._isAggregation) console.log("Pipeline:", JSON.stringify(this._pipeline, null, 2));
        console.log("Options:", JSON.stringify(this._options, null, 2));
    }

    // Helper: Generate a unique hash for this query state
    _generateCacheKey() {
        const signature = JSON.stringify({
            col: this.collection.collectionName,
            filter: this._filter,
            opts: this._options,
            pipe: this._pipeline,
        });
        return "qry:" + createHash("sha1").update(signature).digest("hex");
    }
}
```

---

## Optional add-on

If needed, I may also provide internal dependency modules and/or the full bundled RawMongo snapshot.

Examples of useful dependencies:

* `mongo_client.js`
* `db.js`
* `collection.js`
* `cursor.js`
* `session.js`
* `change_stream.js`
* `pool.js`
* `protocol.js`
* `auth.js`
* `mongo.js`
* `builder.js`
* `model.js`
* `validator.js`
* `schema.js`
* `migrator.js`
* `bucket.js`
* `MongoServiceProvider.js`
* `observer.js`

Use them only to explain the target module accurately. Do **not** expand scope into full-package docs.

---

## Quality gate you must pass before finishing the full documentation

Before finalizing the entire module documentation, internally verify that you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 relevant recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

If the module genuinely lacks some category, explain that precisely instead of inventing content.

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the same high-level layout and chapter styling as `official-documentation-example.md`, including:

  * prominent title/header at the top
  * clear chapter blocks labeled like `CHAPTER N — ...`
  * numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * frequent use of:
    * short paragraphs
    * bullet lists
    * code fences (`js`, `bash`, `json`)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even while following the example format, the new documentation must be **noticeably clearer and more professional** where needed.

### Clarity upgrades

* no duplicate chapters or repeated sections
* no long walls of text without structure
* every section must have:
  * a clear purpose
  * precise definitions
  * at least one working example where applicable

### Technical correctness

* **No invented API**
* if something is uncertain or version-dependent, label it explicitly:
  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* edge cases must be called out near the relevant method/feature
* if code comments suggest intent but runtime code does something narrower, document the runtime truth first

### Enterprise-grade expectations

Include, when relevant:

* safety notes
* cleanup/teardown behavior
* transaction/session implications
* performance notes for large datasets, large batches, or streaming
* operational notes for production boot/shutdown
* logging/redaction notes
* compatibility constraints

Prefer deterministic language over hype.

## 3) One chapter per response rule (hard requirement)

* Output **exactly one chapter per response**
* A chapter may be long, but it must be self-contained and complete
* Do **not** start the next chapter in the same message

### End-of-chapter handoff (required)

At the bottom of every chapter, include:

`Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **RawMongo — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Use this pattern when it fits:

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes**
8. **Security/safety notes**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:
  * ` ```js `
  * ` ```bash `
  * ` ```json `
  * ` ```ts ` only when types help explain behavior
* Prefer short runnable examples
* When showing options objects, document defaults explicitly
* For Node-specific examples, include imports and async wrappers when needed

## 7) Consistency rules

* Keep terminology consistent:
  * `client`
  * `db`
  * `collection`
  * `cursor`
  * `session`
  * `transaction`
  * `builder`
  * `model`
  * `schema`
  * `migration`
  * `bucket`
  * `change stream`
  * `resume token`
  * `pool`
  * `wire protocol`
* Cross-reference by chapter/section number when useful
* Do not rename APIs to sound nicer than the code

---

## Chapter planning guidance

You may split the full documentation into as many chapters as needed, but typical coverage for a substantial RawMongo module should naturally break into chapters like:

* Introduction & Core Philosophy
* Mental Model & Internal Architecture
* Quick Start & First Working Example
* API Reference
* Options / Configuration Deep Dive
* Recipes & Real-World Patterns
* Performance / Debugging / Safety
* FAQ & Reference Appendix

Large modules may need multiple API chapters. Small modules may merge some sections, but all required topics must still be covered.

---

## RawMongo-specific documentation behavior rules

### If the target module is a low-level infrastructure file

Examples: `pool.js`, `protocol.js`, `auth.js`

Then the docs must do all of the following:

* explain why the module exists inside the driver stack
* clearly separate exported API from internal machinery
* describe message flow / buffer flow / socket flow / auth flow in plain English
* document backpressure, batching, buffering, framing, or cryptographic steps only to the extent the code shows them
* explicitly note unsupported or intentionally omitted protocol features if the code says so

### If the target module is a driver-facing public module

Examples: `mongo_client.js`, `db.js`, `collection.js`, `cursor.js`, `session.js`, `change_stream.js`, `admin.js`

Then the docs must:

* mirror the actual driver-style API
* describe what is normalized vs what is raw server behavior
* call out resource ownership (`connect`, `close`, cursor lifecycle, stream closure)
* document transaction/session propagation if present
* document emitted events if the class extends `EventEmitter`

### If the target module is an ORM/high-level module

Examples: `model.js`, `mongo.js`, `builder.js`, `validator.js`

Then the docs must:

* explain how it sits above the driver
* show both convenience behavior and escape hatches
* document global/shared state carefully (`setClient`, caches, registries, defaults)
* explain what is “Laravel-style ergonomics” vs what is still native MongoDB semantics
* call out schema-less defaults when the code shows them

### If the target module is tooling/integration

Examples: `schema.js`, `migrator.js`, `MongoServiceProvider.js`

Then the docs must:

* explain when this code runs (boot time, deploy time, runtime, teardown)
* document environment/config precedence if shown
* document container bindings / singleton names if shown
* explain operational safety and failure behavior
* document idempotency expectations when inferable

### If the target module is storage/streaming

Example: `bucket.js`

Then the docs must:

* explain file metadata vs chunk data
* explain Node stream lifecycle
* document upload/download variants
* document deletion/rename semantics
* call out cleanup and error propagation

---

## Style example for Chapter 1

At least the first chapter should follow this style and density, but it must describe the **actual target module**, not generic RawMongo ideas.

```md
## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mongo_client.js` is RawMongo’s primary client entry point — a server-side, EventEmitter-based module responsible for turning a MongoDB connection URL into a live driver runtime.

It does more than just “open a socket.” In RawMongo, `MongoClient` is the bridge between:

* connection URL parsing
* connection-pool creation
* authentication bootstrap
* database selection
* session creation
* command execution
* cluster-wide change stream access
* global ORM wiring for `Model` and `Mongo`

That makes it both a **driver primitive** and a **stack-wide integration point**.

Developers should use this module when they need a real RawMongo client lifecycle: connect, choose a database, start sessions, run commands, and close resources predictably.

---

# **2. What Problem Does This Module Solve?**

Modern application backends need a MongoDB client that is not just functional, but operationally predictable.

### **✔ Challenge 1 — Connection state must be explicit**

Applications need a clean way to move from “I have a URL” to “I have a connected client.”

### **✔ Challenge 2 — Driver and ORM layers must agree on the same client**

If the raw driver and the model/query layer are wired separately, subtle bugs appear.

### **✔ Challenge 3 — Sessions and transactions must flow through commands**

A client must attach session state consistently when commands execute.

### **✔ Challenge 4 — Connection reuse matters in production**

One socket per query is not acceptable. Pooling must be part of the design.

### **✔ Challenge 5 — Shutdown must be predictable**

A production app needs to close pooled connections cleanly.

---

# **This module solves all of that by acting as RawMongo’s central client runtime.**

### **✓ URL-driven connection setup**

The client parses host, port, credentials, pool sizing, auth source, and default DB name from the connection string and options.

### **✓ Pool-backed execution**

Commands do not open ad-hoc sockets. They borrow connections from a pool and release them afterward.

### **✓ Session-aware command execution**

When a session is provided, the client injects logical session and transaction fields into the command flow.

### **✓ Global ORM bridging**

A successful connection also wires RawMongo’s `Model` and `Mongo` helpers to the active client.

### **✓ Predictable teardown**

Closing the client closes the underlying pool.

---

# **3. Why This Design Exists**

RawMongo’s philosophy is:

### **“Use native MongoDB semantics, but make lifecycle behavior explicit.”**

This module therefore avoids hiding critical operational behavior.

It does **not** pretend that:

* sessions are automatic magic
* pooled resources clean themselves up
* database selection is unrelated to connection setup
* higher-level models should maintain a separate client by default

Instead, it centralizes those responsibilities in one place.

---

# **4. Relationship to the Rest of RawMongo**

`MongoClient` sits at the center of the stack.

### **It directly powers the driver layer**

* `Db`
* `Collection`
* `ClientSession`
* `ChangeStream`

### **It also bootstraps the higher-level data layer**

* `Model.setClient(...)`
* `Mongo.setClient(...)`
* default database wiring for both

This makes it a foundational module even when your app mostly uses models or query builders.

---

# **5. Who Should Use This Module?**

Use this module when you want:

* explicit connection lifecycle management
* session and transaction support
* raw database/collection access
* predictable pool-backed execution
* a single source of truth for both driver and ORM layers

Do not use this module as a replacement for collection-level or model-level abstractions when those are a better fit for the task.

---

# **6. Summary**

This module is the root of RawMongo’s runtime database behavior. If your code needs to connect, execute, stream, transact, or shut down safely, this is where that lifecycle begins.
```

---

Now begin with **Chapter 1** for the module I provide.