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

**Module name:** `Model`
**Module path:** `src/rawmongo/orm/model.js`
**Source code:** (provided below)

```js
'use strict';

// src/rawmongo/orm/model.js

import BSON from "#bson";
import { QueryBuilder } from "./builder.js";
import { Validator } from "./validator.js";

const { ObjectId } = BSON;

const EMPTY_ARRAY = Object.freeze([]);

const kCollectionCache = Symbol("rawmongo.model.collectionCache");
const kAttrMetaCache = Symbol("rawmongo.model.attrMetaCache");
const kRegistered = Symbol("rawmongo.model.registered");

export class Model {
    static _client = null;
    static _cache = null;

    // Bumped whenever any Model (or subclass) calls setClient().
    // Used to invalidate hot-path caches without scanning subclasses.
    static _clientEpoch = 0;

    // Optional registry for polymorphic relationships (type -> ModelClass).
    // Shared across all subclasses.
    static _registry = new Map();

    // Cache for dynamically created morph models (dbName + collectionName -> DynamicModel).
    // Shared across all subclasses.
    static _dynamicMorphModels = new Map();

    constructor(data = {}) {
        this._doc = data;
        this._id = data?._id ?? null;

        // Opportunistically auto-register the class for polymorphic lookups.
        const ctor = this.constructor;
        if (ctor && ctor !== Model && ctor.name && ctor[kRegistered] !== true) {
            ctor[kRegistered] = true;
            if (!Model._registry.has(ctor.name)) {
                Model._registry.set(ctor.name, ctor);
            }
        }
    }

    // ==========================================
    // Global wiring
    // ==========================================

    static setClient(client) {
        this._client = client;
        // Global epoch bump (invalidates all cached collection handles).
        Model._clientEpoch = (Model._clientEpoch + 1) | 0;
    }

    static setCache(cache) {
        this._cache = cache;
    }

    /**
     * Register a model for polymorphic relations.
     * Usage:
     *   Model.register(User); // registers by class name
     *   Model.registerAs('User', User);
     */
    static register(modelClass, name = modelClass?.name) {
        if (!modelClass) return modelClass;
        if (!name) throw new Error("Model.register(modelClass): modelClass.name is required");
        modelClass[kRegistered] = true;
        Model._registry.set(name, modelClass);
        return modelClass;
    }

    static registerAs(name, modelClass) {
        if (!name) throw new Error("Model.registerAs(name, modelClass): name is required");
        if (!modelClass) throw new Error("Model.registerAs(name, modelClass): modelClass is required");
        modelClass[kRegistered] = true;
        Model._registry.set(name, modelClass);
        return modelClass;
    }

    static resolve(name) {
        return name ? Model._registry.get(name) || null : null;
    }

    // ==========================================
    // Schema hooks (optional override)
    // ==========================================

    static get schema() {
        return null; // By default, schemaless
    }

    static get defaults() {
        return null; // By default, no defaults
    }

    /**
     * Default collection name: 'users' for User model.
     */
    static get collectionName() {
        return this.name.toLowerCase() + "s";
    }

    // ==========================================
    // Ultra-hot helpers
    // ==========================================

    static _cacheEngine() {
        return this._cache || Model._cache;
    }

    static _resolveClient() {
        const client = this._client || Model._client;
        if (!client) throw new Error("Database client not set. Call Model.setClient(client).");
        return client;
    }

    static _resolveDbName() {
        // Intentionally allows undefined, because MongoClient.db(undefined)
        // resolves to the URL dbName (or 'test') internally.
        return this._dbName;
    }

    static _collection() {
        // Cache the resolved Collection handle per subclass.
        // This avoids allocating model instances just to resolve a collection,
        // and avoids repeated db()/collection() calls in hot paths.
        const client = this._resolveClient();
        const dbName = this._resolveDbName();
        const colName = this.collectionName;

        const cached = this[kCollectionCache];
        if (
            cached &&
            cached.epoch === Model._clientEpoch &&
            cached.client === client &&
            cached.dbName === dbName &&
            cached.colName === colName
        ) {
            return cached.col;
        }

        const col = client.db(dbName).collection(colName);
        this[kCollectionCache] = {
            epoch: Model._clientEpoch,
            client,
            dbName,
            colName,
            col,
        };
        return col;
    }

    /**
     * Public escape hatch: return the raw driver Collection for this Model.
     * (Backwards compatible addition.)
     */
    static native() {
        return this._collection();
    }

    /**
     * Manually clear per-class caches (useful in tests or dynamic schema setups).
     * Backwards compatible addition.
     */
    static clearCaches(options = {}) {
        // Per-class caches
        this[kCollectionCache] = null;
        this[kAttrMetaCache] = null;

        // Optional global clears
        if (options.global === true) {
            Model._registry.clear();
            Model._dynamicMorphModels.clear();
        }
    }

    // ==========================================
    // Fluent Query Builder
    // ==========================================

    static query() {
        return new QueryBuilder(this._collection(), this, this._cacheEngine());
    }

    static where(...args) {
        return this.query().where(...args);
    }

    static select(...args) {
        return this.query().select(...args);
    }

    static orderBy(...args) {
        return this.query().orderBy(...args);
    }

    static first() {
        return this.query().first();
    }

    // ==========================================
    // Collection helpers (instance)
    // ==========================================

    _getCollection() {
        return this.constructor._collection();
    }

    // Deprecated shim (kept for compatibility if anyone used it).
    _getCollectionOLD() {
        return this._getCollection();
    }

    // ==========================================
    // Validation
    // ==========================================

    validate() {
        const schema = this.constructor.schema;
        if (schema) {
            // Validator returns the doc with defaults applied
            this._doc = Validator.validate(this._doc, schema);
        }
    }

    // ==========================================
    // Instance CRUD
    // ==========================================

    static async create(attributes = {}, options = {}) {
        const instance = new this(attributes);
        await instance.save(options);
        return instance;
    }

    async save(options = {}) {
        // 1. Run Validation (Auto-applies defaults & checks types)
        this.validate();

        // 2. Save
        const col = this._getCollection();
        const doc = this._doc;

        if (doc && doc._id) {
            // Update (never $set _id – immutable)
            const _id = doc._id;
            const set = {};
            let hasAny = false;

            // for..in avoids allocating Object.keys() arrays on large docs
            for (const k in doc) {
                if (k === "_id") continue;
                set[k] = doc[k];
                hasAny = true;
            }

            // If nothing changed besides _id, don't send a no-op update.
            if (hasAny) {
                await col.updateOne({ _id }, { $set: set }, options);
            }
        } else {
            // Insert
            const res = await col.insertOne(doc, options);
            if (res && res.insertedId) {
                doc._id = res.insertedId;
                this._id = res.insertedId;
            }
        }

        return this;
    }

    async delete(options = {}) {
        const id = this._doc?._id;
        if (!id) return;
        const col = this._getCollection();
        await col.deleteOne({ _id: id }, options);
    }

    // ==========================================
    // Accessors & Mutators (Virtual Fields)
    // ==========================================

    static _studlyCase(str) {
        // Keep behavior identical to the original implementation.
        // NOTE: This intentionally preserves trailing underscores (matches the RegExp behavior).
        return String(str).replace(/(?:^|_)(.)/g, (_, c) => c.toUpperCase());
    }

    static _attributeMeta(key, instance) {
        // Per-subclass cache of accessor/mutator lookups.
        // Avoids repeated RegExp + string concat + prototype chain checks.
        let cache = this[kAttrMetaCache];
        if (!cache) {
            cache = new Map();
            this[kAttrMetaCache] = cache;
        }

        const hit = cache.get(key);
        if (hit) return hit;

        const studly = this._studlyCase(key);
        const getterName = "get" + studly + "Attribute";
        const setterName = "set" + studly + "Attribute";

        // Use instance lookup (supports instance-level overrides), but cached per-class.
        const getter = typeof instance[getterName] === "function" ? instance[getterName] : null;
        const setter = typeof instance[setterName] === "function" ? instance[setterName] : null;

        const meta = { getter, setter };
        cache.set(key, meta);
        return meta;
    }

    /**
     * Get a value (supports Accessors).
     * e.g. get('full_name') -> calls getFullNameAttribute()
     */
    get(key) {
        const meta = this.constructor._attributeMeta(key, this);
        if (meta.getter) {
            return meta.getter.call(this, this._doc[key]);
        }
        return this._doc[key];
    }

    /**
     * Set a value (supports Mutators).
     * e.g. set('password', 'secret') -> calls setPasswordAttribute('secret')
     */
    set(key, value) {
        const meta = this.constructor._attributeMeta(key, this);
        if (meta.setter) {
            meta.setter.call(this, value);
        } else {
            this._doc[key] = value;
        }

        // Keep _id mirror in sync if user sets it.
        if (key === "_id") {
            this._id = this._doc._id || null;
        }

        return this;
    }

    /**
     * Mass-assign (mutator aware).
     * Backwards compatible addition.
     */
    fill(attributes = {}) {
        for (const k in attributes) {
            this.set(k, attributes[k]);
        }
        return this;
    }

    /**
     * Convert Model to JSON (for API responses).
     * Includes 'appends' fields and removes 'hidden' fields.
     */
    toJSON() {
        const appends = this.constructor.appends || EMPTY_ARRAY;
        const hidden = this.constructor.hidden || EMPTY_ARRAY;

        // Fast path: no transforms => just shallow clone
        if (appends.length === 0 && hidden.length === 0) {
            return { ...this._doc };
        }

        const output = { ...this._doc };

        if (appends.length > 0) {
            for (let i = 0; i < appends.length; i++) {
                const field = appends[i];
                output[field] = this.get(field);
            }
        }

        if (hidden.length > 0) {
            for (let i = 0; i < hidden.length; i++) {
                delete output[hidden[i]];
            }
        }

        return output;
    }

    /**
     * Alias for toJSON(), but semantically clearer when you want a plain object.
     * Backwards compatible addition.
     */
    toObject() {
        return this.toJSON();
    }

    // Compatibility shim (in case anything referenced the old instance helper)
    _studlyCase(str) {
        return this.constructor._studlyCase(str);
    }

    // ==========================================
    // Relationships
    // ==========================================

    hasMany(RelatedModel, foreignKey = null, localKey = "_id") {
        if (!foreignKey) foreignKey = this.constructor.name.toLowerCase() + "_id";
        return RelatedModel.query().where(foreignKey, this._doc[localKey]);
    }

    hasOne(RelatedModel, foreignKey = null, localKey = "_id") {
        return this.hasMany(RelatedModel, foreignKey, localKey);
    }

    belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id") {
        if (!foreignKey) foreignKey = RelatedModel.name.toLowerCase() + "_id";

        const idToFind = this._doc[foreignKey];
        const builder = RelatedModel.query();

        if (!idToFind) return builder.where("_id", null);
        return builder.where(ownerKey, idToFind);
    }

    belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id") {
        if (!foreignKey) foreignKey = RelatedModel.name.toLowerCase() + "_ids";
        const ids = this._doc[foreignKey] || EMPTY_ARRAY;
        return RelatedModel.query().whereIn(relatedKey, ids);
    }

    belongsToManyInverse(RelatedModel, foreignKey = null) {
        if (!foreignKey) foreignKey = this.constructor.name.toLowerCase() + "_ids";
        // Query: { role_ids: this._id } matches arrays containing the value
        return RelatedModel.query().where(foreignKey, this._doc._id);
    }

    hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null) {
        if (!firstKey) firstKey = this.constructor.name.toLowerCase() + "_id";
        if (!secondKey) secondKey = IntermediateModel.name.toLowerCase() + "_id";

        const builder = RelatedModel.query();
        builder._isAggregation = true;
        builder._pipeline.push(
            {
                $lookup: {
                    from: IntermediateModel.collectionName,
                    localField: secondKey,
                    foreignField: "_id",
                    as: "__intermediate_doc",
                },
            },
            { $match: { [`__intermediate_doc.${firstKey}`]: this._doc._id } },
            { $project: { __intermediate_doc: 0 } }
        );

        return builder;
    }

    morphMany(RelatedModel, name) {
        const type = this.constructor.name;
        const id = this._doc._id;

        return RelatedModel.query().where(`${name}_id`, id).where(`${name}_type`, type);
    }

    async morphTo(name) {
        const id = this._doc[`${name}_id`];
        const type = this._doc[`${name}_type`];

        if (!id || !type) return null;

        // 1) Prefer explicit registry (correct collectionName overrides)
        let Related = Model.resolve(type);

        // 2) Fallback: infer collection name (simple pluralizer) and cache a dynamic model
        if (!Related) {
            const collectionName = type.toLowerCase() + "s";
            const dbName = this.constructor._dbName;
            const cacheKey = `${dbName ?? ""}\u0000${collectionName}`;

            Related = Model._dynamicMorphModels.get(cacheKey);
            if (!Related) {
                Related = class DynamicModel extends Model {
                    static get collectionName() {
                        return collectionName;
                    }
                };
                // Bind to the same DB context as the parent model (if any).
                if (dbName !== undefined) Related._dbName = dbName;
                Model._dynamicMorphModels.set(cacheKey, Related);
            }
        }

        return Related.query().find(id);
    }

    // ==========================================
    // Hydration helpers
    // ==========================================

    static _hydrateOne(doc) {
        return doc ? new this(doc) : null;
    }

    static _hydrateMany(docs) {
        if (!docs || docs.length === 0) return [];
        const out = new Array(docs.length);
        for (let i = 0; i < docs.length; i++) out[i] = new this(docs[i]);
        return out;
    }

    // ==========================================
    // Mongosh parity & collection-level helpers
    // ==========================================

    static async createIndex(keySpec, options) {
        return this._collection().createIndex(keySpec, options);
    }

    static async createIndexes(indexSpecs, options) {
        return this._collection().createIndexes(indexSpecs, options);
    }

    static async dropIndex(indexName) {
        return this._collection().dropIndex(indexName);
    }

    static async dropIndexes(options) {
        return this._collection().dropIndexes(options);
    }

    static async getIndexes() {
        return this._collection().getIndexes();
    }

    static async listIndexes() {
        return this._collection().listIndexes();
    }

    static async reIndex() {
        return this._collection().reIndex();
    }

    static async hideIndex(indexName) {
        return this._collection().hideIndex(indexName);
    }

    static async unhideIndex(indexName) {
        return this._collection().unhideIndex(indexName);
    }

    static async distinct(key, filter, options) {
        return this._collection().distinct(key, filter, options);
    }

    static watch(pipeline, options) {
        return this._collection().watch(pipeline, options);
    }

    static async bulkWrite(operations, options) {
        return this._collection().bulkWrite(operations, options);
    }

    // ==========================================
    // Stats & diagnostics
    // ==========================================

    static async stats(options) {
        return this._collection().stats(options);
    }

    static async dataSize() {
        return this._collection().dataSize();
    }

    static async storageSize() {
        return this._collection().storageSize();
    }

    static async totalIndexSize() {
        return this._collection().totalIndexSize();
    }

    static async totalSize() {
        return this._collection().totalSize();
    }

    static async isCapped() {
        return this._collection().isCapped();
    }

    static async latencyStats(options) {
        return this._collection().latencyStats(options);
    }

    // ==========================================
    // Management
    // ==========================================

    static async validate(options) {
        return this._collection().validate(options);
    }

    static async renameCollection(newName, dropTarget) {
        return this._collection().renameCollection(newName, dropTarget);
    }

    static async drop() {
        return this._collection().drop();
    }

    static async mapReduce(map, reduce, options) {
        return this._collection().mapReduce(map, reduce, options);
    }

    static explain(verbosity) {
        return this._collection().explain(verbosity);
    }

    // ==========================================
    // Sharding
    // ==========================================

    static async getShardDistribution() {
        return this._collection().getShardDistribution();
    }

    static async getShardVersion() {
        return this._collection().getShardVersion();
    }

    static async analyzeShardKey(key) {
        return this._collection().analyzeShardKey(key);
    }

    static async configureQueryAnalyzer(options) {
        return this._collection().configureQueryAnalyzer(options);
    }

    // ==========================================
    // Legacy / Deprecated
    // ==========================================

    static async count(filter, options) {
        return this._collection().count(filter, options);
    }

    static async remove(filter, options) {
        return this._collection().remove(filter, options);
    }

    static async findAndModify(options) {
        return this._collection().findAndModify(options);
    }

    // ==========================================
    // Hydrated lookup helpers
    // ==========================================

    static async findById(id, options = {}) {
        const doc = await this._collection().findById(id, options);
        return this._hydrateOne(doc);
    }

    static async findBy(field, value, options = {}) {
        const doc = await this._collection().findBy(field, value, options);
        return this._hydrateOne(doc);
    }

    static async findAllBy(field, value, options = {}) {
        const docs = await this._collection().findAllBy(field, value, options);
        return this._hydrateMany(docs);
    }

    static async findByEmail(email, options = {}) {
        const doc = await this._collection().findByEmail(email, options);
        return this._hydrateOne(doc);
    }

    static async findByUsername(username, options = {}) {
        const doc = await this._collection().findByUsername(username, options);
        return this._hydrateOne(doc);
    }

    static async exists(filter = {}) {
        return this._collection().exists(filter);
    }

    static async pluck(field, filter = {}) {
        return this._collection().pluck(field, filter);
    }

    static async random(size = 1) {
        const docs = await this._collection().random(size);
        return this._hydrateMany(docs);
    }

    static async latest(limit = 1) {
        const docs = await this._collection().latest(limit);
        return this._hydrateMany(docs);
    }

    static async oldest(limit = 1) {
        const docs = await this._collection().oldest(limit);
        return this._hydrateMany(docs);
    }

    static async chunk(size, callback) {
        const col = this._collection();
        return col.chunk(size, async (batch) => {
            const models = this._hydrateMany(batch);
            return callback(models);
        });
    }

    // ==========================================
    // Native Driver pass-throughs (raw driver behavior)
    // ==========================================

    static async insertOne(doc, options) {
        return this._collection().insertOne(doc, options);
    }

    static async insertMany(docs, options) {
        return this._collection().insertMany(docs, options);
    }

    /**
     * Universal Find.
     * - If arg is ID (string/ObjectId) -> Promise<Model> (ORM Mode)
     * - If arg is Filter (Object) -> FindCursor (Driver Mode)
     */
    static find(arg, options) {
        if (typeof arg === "string" || arg instanceof ObjectId) {
            return this.query().find(arg);
        }
        return this._collection().find(arg || {}, options);
    }

    static async findOne(filter, options) {
        return this._collection().findOne(filter, options);
    }

    static async estimatedDocumentCount(options) {
        return this._collection().estimatedDocumentCount(options);
    }

    static async countDocuments(filter, options) {
        return this._collection().countDocuments(filter, options);
    }

    static aggregate(pipeline, options) {
        return this._collection().aggregate(pipeline, options);
    }

    static async updateOne(filter, update, options) {
        return this._collection().updateOne(filter, update, options);
    }

    static async updateMany(filter, update, options) {
        return this._collection().updateMany(filter, update, options);
    }

    static async replaceOne(filter, replacement, options) {
        return this._collection().replaceOne(filter, replacement, options);
    }

    // Raw (driver-mode) atomic helpers
    static async findOneAndUpdate(filter, update, options) {
        return this._collection().findOneAndUpdate(filter, update, options);
    }

    static async findOneAndReplace(filter, replacement, options) {
        return this._collection().findOneAndReplace(filter, replacement, options);
    }

    static async deleteOne(filter, options) {
        return this._collection().deleteOne(filter, options);
    }

    static async deleteMany(filter, options) {
        return this._collection().deleteMany(filter, options);
    }

    static async findOneAndDelete(filter, options) {
        return this._collection().findOneAndDelete(filter, options);
    }

    // Hydrated variants (opt-in, no behavior changes to existing raw pass-throughs)
    static async findOneAndUpdateModel(filter, update, options) {
        const doc = await this._collection().findOneAndUpdate(filter, update, options);
        return this._hydrateOne(doc);
    }

    static async findOneAndDeleteModel(filter, options) {
        const doc = await this._collection().findOneAndDelete(filter, options);
        return this._hydrateOne(doc);
    }

    // ==========================================
    // Atlas Search Indexes
    // ==========================================

    static async createSearchIndex(description) {
        return this._collection().createSearchIndex(description);
    }

    static async createSearchIndexes(descriptions) {
        return this._collection().createSearchIndexes(descriptions);
    }

    static async dropSearchIndex(name) {
        return this._collection().dropSearchIndex(name);
    }

    static async updateSearchIndex(name, definition) {
        return this._collection().updateSearchIndex(name, definition);
    }

    static async listSearchIndexes(options = {}) {
        return this._collection().listSearchIndexes(options);
    }
}

```

# Dependencies (internal)

1. Builder: src/rawmongo/orm/builder.js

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

2. Validator: src/rawmongo/orm/validator.js


```js
'use strict';

// src/rawmongo/orm/validator.js

import BSON  from '#bson';

const { ObjectId } = BSON;

export class Validator {
  /**
   * Validates a document against a schema definition.
   * @param {Object} doc - The data object
   * @param {Object} schema - The schema definition
   * @returns {Object} - The doc with default values applied
   */
  static validate(doc, schema) {
    if (!schema) return doc; // No schema? No problem.

    const validatedDoc = { ...doc };

    for (const [field, rules] of Object.entries(schema)) {
      // 1. Normalize Rule (allow shorthand: name: String)
      const rule = this._normalizeRule(rules);

      let value = validatedDoc[field];

      // 2. Apply Defaults (only if strictly undefined)
      if (value === undefined && rule.default !== undefined) {
        value = typeof rule.default === 'function' ? rule.default() : rule.default;
        validatedDoc[field] = value;
      }

      // 3. Check Required
      if (rule.required && (value === undefined || value === null || value === '')) {
        throw new Error(`Validation Error: Field '${field}' is required.`);
      }

      // If value is null/undefined and not required, skip type checks
      if (value === undefined || value === null) continue;

      // 4. Check Type
      if (rule.type) {
        this._checkType(field, value, rule.type);
      }

      // 5. Check Enums
      if (rule.enum && !rule.enum.includes(value)) {
        throw new Error(`Validation Error: Field '${field}' must be one of [${rule.enum.join(', ')}].`);
      }

      // 6. Check Min/Max (Numbers)
      if (typeof value === 'number') {
        if (rule.min !== undefined && value < rule.min) throw new Error(`Validation Error: '${field}' must be >= ${rule.min}`);
        if (rule.max !== undefined && value > rule.max) throw new Error(`Validation Error: '${field}' must be <= ${rule.max}`);
      }

      // 7. Check Regex (Strings)
      if (rule.match && typeof value === 'string') {
        if (!rule.match.test(value)) throw new Error(`Validation Error: '${field}' format is invalid.`);
      }
    }

    return validatedDoc;
  }

  static _normalizeRule(rule) {
    // Shorthand: { name: String } -> { name: { type: String } }
    if (typeof rule === 'function' || Array.isArray(rule)) {
      return { type: rule };
    }
    // Already detailed object?
    if (typeof rule === 'object' && rule !== null && !rule.type && !rule.required && !rule.default) {
       // It's a nested object definition, handle differently or treat as flexible Object
       return { type: Object }; 
    }
    return rule;
  }

  static _checkType(field, value, type) {
    // 1. String
    if (type === String && typeof value !== 'string') {
        throw new Error(`Validation Error: '${field}' must be a String.`);
    }
    // 2. Number
    if (type === Number && typeof value !== 'number') {
        throw new Error(`Validation Error: '${field}' must be a Number.`);
    }
    // 3. Boolean
    if (type === Boolean && typeof value !== 'boolean') {
        throw new Error(`Validation Error: '${field}' must be a Boolean.`);
    }
    // 4. Date
    if (type === Date && !(value instanceof Date)) {
        throw new Error(`Validation Error: '${field}' must be a Date.`);
    }
    // 5. Array
    if (type === Array && !Array.isArray(value)) {
        throw new Error(`Validation Error: '${field}' must be an Array.`);
    }
    // 6. ObjectId
    if (type === ObjectId && !ObjectId.isValid(value)) {
        throw new Error(`Validation Error: '${field}' must be a valid ObjectId.`);
    }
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