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

**Module name:** `DB (Database)`
**Module path:** `src/rawmongo/driver/db.js`
**Source code:** (provided below)

```js
'use strict';

// src/rawmongo/driver/db.js

import { Collection } from './collection.js';
//import { ReadPreference } from './read_preference.js'; // Optional stub if not yet created
import { Admin } from './admin.js';

import { ChangeStream } from './change_stream.js';
import { AggregationCursor } from './cursor.js'; // Ensure imported

/**
 * Represents a MongoDB Database.
 * The core command hub for database-level operations.
 */
export class Db {
  /**
   * @param {MongoClient} client
   * @param {string} databaseName
   * @param {Object} options
   */
  constructor(client, databaseName, options = {}) {
    this.client = client;
    this.databaseName = databaseName;
    this.options = options;
    
    // 6️⃣ Read/Write Concern & Preferences
    this.readPreference = options.readPreference || 'primary';
    this.readConcern = options.readConcern;
    this.writeConcern = options.writeConcern;
  }

  // ==========================================
  // 1️⃣ Collection Access & Management
  // ==========================================

  /**
   * Get a Collection instance.
   * @param {string} name - The name of the collection
   * @returns {Collection}
   */
  collection(name, options = {}) {
    return new Collection(this, name, options);
  }

  /**
   * Create a collection explicitly.
   * @param {string} name 
   * @param {Object} options 
   */
  async createCollection(name, options = {}) {
    return this.command({ create: name, ...options });
  }

  /**
   * Drop a collection.
   * @param {string} name 
   */
  async dropCollection(name) {
    return this.command({ drop: name });
  }

  /**
   * Rename a collection.
   * Note: This must be run against the 'admin' db effectively.
   * @param {string} fromCollection 
   * @param {string} toCollection 
   * @param {Object} options 
   */
  async renameCollection(fromCollection, toCollection, options = {}) {
    // renameCollection command must be run against the 'admin' database
    const cmd = {
      renameCollection: `${this.databaseName}.${fromCollection}`,
      to: `${this.databaseName}.${toCollection}`,
      dropTarget: options.dropTarget || false,
      ...options
    };
    return this.client.executeCommand('admin', cmd);
  }

  /**
   * Fetch all collections in the database.
   * @param {Object} options 
   * @returns {Promise<Collection[]>}
   */
  async collections(options = {}) {
    const res = await this.command({ listCollections: 1, ...options });
    const batch = res.cursor?.firstBatch || [];
    // Convert raw info objects to Collection instances
    return batch.map(info => new Collection(this, info.name));
  }

  // ==========================================
  // 2️⃣ Database Lifecycle
  // ==========================================

  /**
   * Drop the current database.
   */
  async dropDatabase() {
    return this.command({ dropDatabase: 1 });
  }

  /**
   * Get database statistics.
   * @param {Object} options 
   */
  async stats(options = {}) {
    return this.command({ dbStats: 1, scale: options.scale || 1 });
  }

  // ==========================================
  // 3️⃣ Commands & Low-Level Access
  // ==========================================

  /**
   * Execute a database-level command.
   * @param {Object} command - The command to execute
   * @returns {Promise<Object>}
   */
  async command(command, options = {}) {
    // Inject default read/write concerns if not present
    // (Simplified for this architecture)
    return this.client.executeCommand(this.databaseName, command, options);
  }

  /**
   * Return a Db instance for the 'admin' database.
   */
/**
   * Return an Admin instance for this database.
   * @returns {Admin}
   */
  admin() {
    return new Admin(this);
  }

  /**
   * Execute a command against the admin database.
   * (Internal/Legacy helper)
   */
  async executeDbAdminCommand(command, options = {}) {
    return this.client.executeCommand('admin', command, options);
  }

  // ==========================================
  // 4️⃣ Index Management (Database-Scoped)
  // These proxy to collection commands.
  // ==========================================

  async createIndex(collectionName, indexSpec, options = {}) {
    return this.createIndexes(collectionName, [ { key: indexSpec, ...options } ]);
  }

  async createIndexes(collectionName, indexSpecs, options = {}) {
    // Ensure specs are formatted correctly (name generation if missing)
    const indexes = indexSpecs.map(spec => {
      if (!spec.name) {
        // Simple name generation: key_1_key_minus_1
        spec.name = Object.entries(spec.key).map(([k, v]) => `${k}_${v}`).join('_');
      }
      return spec;
    });

    const cmd = {
      createIndexes: collectionName,
      indexes: indexes,
      ...options
    };
    return this.command(cmd);
  }

  async dropIndex(collectionName, indexName, options = {}) {
    const cmd = {
      dropIndexes: collectionName,
      index: indexName,
      ...options
    };
    return this.command(cmd);
  }

  async dropIndexes(collectionName, options = {}) {
    return this.dropIndex(collectionName, '*', options);
  }

  async listIndexes(collectionName, options = {}) {
    const cmd = {
      listIndexes: collectionName,
      ...options
    };
    const res = await this.command(cmd);
    return res.cursor?.firstBatch || [];
  }

  async indexInformation(collectionName, options = {}) {
    const indexes = await this.listIndexes(collectionName, options);
    // Transform into object map { name: [[key, direction], ...] }
    const info = {};
    for (const idx of indexes) {
      info[idx.name] = Object.entries(idx.key);
    }
    return info;
  }

  // ==========================================
  // 5️⃣ User & Authentication (Legacy/Admin)
  // ==========================================

  async addUser(username, password, options = {}) {
    const cmd = {
      createUser: username,
      pwd: password,
      roles: options.roles || ['readWrite'],
      ...options
    };
    return this.command(cmd);
  }

  async removeUser(username, options = {}) {
    return this.command({ dropUser: username, ...options });
  }

  // 'authenticate' and 'logout' are largely deprecated in modern drivers 
  // (auth happens at connection handshake), but stubbing them for compat:
  async authenticate() {
    throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
  }
  
  async logout() {
    // No-op or simply close client? Usually no-op in modern drivers.
    return { ok: 1 };
  }
  /**
   * Watch for changes on the entire database.
   */
  watch(pipeline = [], options = {}) {
    return new ChangeStream(this, pipeline, options);
  }

  /**
   * Run an aggregation pipeline on the database (e.g. $currentOp).
   */
  aggregate(pipeline, options = {}) {
     // DB-level aggregation usually targets collection '1' conceptually
     const ns = `${this.databaseName}.1`;
     return new AggregationCursor(this.client, ns, pipeline, { ...options, aggregate: 1 });
  }



  // ==========================================
  // 🐚 Shell Compatibility & Helpers
  // ==========================================

  /**
   * Returns the current connection object.
   */
  getMongo() {
    return this.client;
  }

  /**
   * Returns the current database name.
   */
  getName() {
    return this.databaseName;
  }

  /**
   * Returns a collection object (Alias for .collection()).
   * Useful for reserved names or shell parity.
   */
  getCollection(name) {
    return this.collection(name);
  }

  /**
   * Accesses another database without switching the current db instance.
   */
  getSiblingDB(name) {
    return this.client.db(name);
  }

  /**
   * Runs an arbitrary database command (Alias for .command()).
   */
  async runCommand(command, options = {}) {
    return this.command(command, options);
  }

  // ==========================================
  // 👁️ Views & Collections Management
  // ==========================================

  /**
   * Creates a view.
   * @param {string} name - Name of the view to create
   * @param {string} source - Name of the source collection
   * @param {Array} pipeline - Aggregation pipeline
   */
  async createView(name, source, pipeline, options = {}) {
    const cmd = {
      create: name,
      viewOn: source,
      pipeline: pipeline,
      ...options
    };
    return this.command(cmd);
  }

  /**
   * Returns info on collections and views.
   */
  async getCollectionInfos(filter = {}, options = {}) {
    const res = await this.command({ 
      listCollections: 1, 
      filter: filter, 
      ...options 
    });
    return res.cursor?.firstBatch || [];
  }

  /**
   * Lists names of all collections and views.
   */
  async getCollectionNames() {
    const infos = await this.getCollectionInfos();
    return infos.map(info => info.name);
  }

  // ==========================================
  // ⚙️ Admin & Profiling
  // ==========================================

  /**
   * Lists all database commands provided by the server.
   */
  async listCommands() {
    return this.command({ listCommands: 1 });
  }

  /**
   * Returns the current profiling level and slowms setting.
   */
  async getProfilingStatus() {
    return this.command({ profile: -1 });
  }

  /**
   * Sets the database profiler level.
   * @param {number} level - 0=off, 1=slow ops, 2=all
   * @param {Object} options - { slowms: 100, ... }
   */
  async setProfilingLevel(level, options = {}) {
    const cmd = { profile: level, ...options };
    return this.command(cmd);
  }

  // ==========================================
  // 📝 Logging & Diagnostics (Admin Context)
  // ==========================================

  /**
   * Returns log verbosity settings (Must run on Admin).
   */
  async getLogComponents() {
    return this.client.executeCommand('admin', { getParameter: 1, logComponentVerbosity: 1 });
  }

  /**
   * Sets verbosity for log components (Must run on Admin).
   */
  async setLogLevel(level, component) {
    const verbosity = component ? { [component]: level } : { verbosity: level };
    return this.client.executeCommand('admin', { 
      setParameter: 1, 
      logComponentVerbosity: verbosity 
    });
  }

  // printShardingStatus is strictly a shell pretty-printer helper.
  // We can stub it or simply omit it as it requires complex formatting of config DB data.
  printShardingStatus() {
    console.warn("RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.");
  }

  commandHelp(command) {
      console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
  }
}
```

# Dependencies (internal)

1. Collection: src/rawmongo/driver/collection.js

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

2. Cursor: src/rawmongo/driver/cursor.js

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

3. Admin: src/rawmongo/driver/admin.js

```js
'use strict';

// src/rawmongo/driver/admin.js

/**
 * Admin
 * Helper for running server-level administrative commands.
 * Commands are always executed against the 'admin' database.
 */
export class Admin {
  /**
   * @param {Db} db - A Db instance (used to access the client)
   */
  constructor(db) {
    this.db = db;
  }

  /**
   * Execute a command against the 'admin' database.
   * @param {Object} command 
   * @param {Object} options 
   */
  async command(command, options = {}) {
    return this.db.client.executeCommand('admin', command, options);
  }

  // ==========================================
  // Server & Cluster Info
  // ==========================================

  /**
   * Get the build information for the server.
   */
  async buildInfo(options = {}) {
    return this.command({ buildInfo: 1 }, options);
  }

  /**
   * Get the current status of the server.
   */
  async serverStatus(options = {}) {
    return this.command({ serverStatus: 1 }, options);
  }

  /**
   * Check if the server is alive.
   */
  async ping(options = {}) {
    return this.command({ ping: 1 }, options);
  }

  /**
   * List all databases on the server.
   */
  async listDatabases(options = {}) {
    return this.command({ listDatabases: 1 }, options);
  }

  /**
   * Get the status of the replica set (if applicable).
   */
  async replSetGetStatus(options = {}) {
    return this.command({ replSetGetStatus: 1 }, options);
  }

  /**
   * Validate a collection's data structures.
   * @param {string} collectionName 
   * @param {Object} options 
   */
  async validateCollection(collectionName, options = {}) {
    const cmd = {
      validate: collectionName,
      ...options
    };
    // Note: 'validate' command usually runs on the SPECIFIC db, not always admin.
    // However, the official Admin class runs it on the context DB provided.
    // If this Admin instance was created via db.admin(), strictly speaking
    // Admin commands run on 'admin', but validate is db-scoped.
    // FOR SAFETY: In the official driver, `validateCollection` exists on `Admin` 
    // but implies checking the DB that spawned the admin instance? 
    // Actually, usually `validate` is run via `db.command()`. 
    // If we strictly follow the 'admin' db rule for this class, this might fail for 
    // user DBs. But for full API parity, we implement it here executing on the 
    // *original* db name if meant for a specific collection, or 'admin' if system.
    
    // Correction: The `Admin` class in official driver is strictly for Admin DB commands.
    // `validate` is often found on `Db` or `Collection`. 
    // IF the user wants it here, we will execute it against the PARENT db 
    // (this.db.databaseName) rather than forced 'admin', 
    // OR we assume the user is validating an admin collection.
    
    // Implementation Decision: Use the client's executeCommand with the PARENT database 
    // name, not forced 'admin', because one usually validates their own data.
    return this.db.client.executeCommand(this.db.databaseName, cmd, options);
  }
}
```

4. ChangeStream: src/rawmongo/driver/change_stream.js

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