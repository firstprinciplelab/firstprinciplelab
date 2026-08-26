
'use strict';

// src/rawmongo/driver/collection.js

import BSON  from "#bson";
import { FindCursor, AggregationCursor } from "./cursor.js";
import { ChangeStream } from "./change_stream.js";
import { QueryBuilder } from "../orm/builder.js";
import { commandResultError } from "../errors.js";
import { EXECUTION_OPTION_KEYS as DRIVER_EXECUTION_OPTION_KEYS, pickExecutionOptions } from "../operations/options.js";
import { assertReplacementDocument, executeBulkPlan, finalizeBulkWriteResult, normalizeBulkOperations, planBulkWrite } from "../operations/bulk.js";
import { assertDestructiveIntent, isEmptyMongoFilter } from "../operations/destructive-intent.js";
import { WritePlan } from "../orm/write-plan.js";
import {
    normalizeDeleteResult, normalizeInsertManyResult, normalizeInsertOneResult, normalizeUpdateResult,
} from "../results/write_result.js";

const { ObjectId } = BSON;



const READ_OPERATION_STRIP_KEYS = [
    "writeConcern",
    "bypassDocumentValidation",
    "ordered",
];

const WRITE_OPERATION_STRIP_KEYS = [
    "readConcern",
];

const INSERT_COMMAND_OPTION_KEYS = [
    "writeConcern",
    "bypassDocumentValidation",
    "comment",
];

const UPDATE_COMMAND_OPTION_KEYS = [
    "writeConcern",
    "bypassDocumentValidation",
    "comment",
    "let",
];

const UPDATE_ENTRY_OPTION_KEYS = [
    "collation",
    "arrayFilters",
    "hint",
];

const DELETE_COMMAND_OPTION_KEYS = [
    "writeConcern",
    "comment",
    "let",
];

const DELETE_ENTRY_OPTION_KEYS = [
    "collation",
    "hint",
];

const DISTINCT_COMMAND_OPTION_KEYS = [
    "readConcern",
    "collation",
    "comment",
    "maxTimeMS",
    "hint",
];

const COUNT_COMMAND_OPTION_KEYS = [
    "readConcern",
    "collation",
    "comment",
    "maxTimeMS",
    "hint",
    "limit",
    "skip",
];

const FIND_AND_MODIFY_WRITE_OPTION_KEYS = [
    "writeConcern",
    "maxTimeMS",
    "collation",
    "arrayFilters",
    "hint",
    "let",
    "comment",
    "bypassDocumentValidation",
];

const FIND_AND_MODIFY_DELETE_OPTION_KEYS = [
    "writeConcern",
    "maxTimeMS",
    "collation",
    "hint",
    "let",
    "comment",
];

function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

function isObject(value) {
    return value !== null && typeof value === "object";
}

function cleanUndefined(obj) {
    for (const key of Object.keys(obj)) {
        if (obj[key] === undefined) delete obj[key];
    }
    return obj;
}

function pickDefined(source, keys) {
    const out = {};
    if (!isObject(source)) return out;

    for (const key of keys) {
        if (hasOwn(source, key) && source[key] !== undefined) {
            out[key] = source[key];
        }
    }

    return out;
}

function assignDefined(target, source, keys) {
    if (!isObject(source)) return target;

    for (const key of keys) {
        if (hasOwn(source, key) && source[key] !== undefined) {
            target[key] = source[key];
        }
    }

    return target;
}

function removeKeys(target, keys) {
    for (const key of keys) {
        delete target[key];
    }
    return target;
}

function assertCommandOk(result, context = {}) {
    const error = commandResultError(result, context);
    if (error) {
        error.result = result || null;
        throw error;
    }
    return result;
}

function wantsReturnAfter(options = {}) {
    if (options.returnDocument !== undefined) {
        return options.returnDocument === "after";
    }

    if (options.returnOriginal !== undefined) {
        return options.returnOriginal === false;
    }

    if (options.new !== undefined) {
        return !!options.new;
    }

    return false;
}

function assignFindAndModifyProjection(cmd, options = {}) {
    const projection = options.projection !== undefined ? options.projection : options.fields;
    if (projection !== undefined) cmd.fields = projection;
}

function mergeOperationOptions(collection, options = {}) {
    const db = collection.db || {};
    const dbOptions = isObject(db.options) ? db.options : {};
    const collectionOptions = isObject(collection.options) ? collection.options : {};

    const inheritedDbOptions = {
        ...(db.readPreference !== undefined ? { readPreference: db.readPreference } : {}),
        ...(db.readConcern !== undefined ? { readConcern: db.readConcern } : {}),
        ...(db.writeConcern !== undefined ? { writeConcern: db.writeConcern } : {}),
    };

    return cleanUndefined({
        ...dbOptions,
        ...inheritedDbOptions,
        ...collectionOptions,
        ...(isObject(options) ? options : {}),
    });
}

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


    write(filter = {}, options = {}) { return new WritePlan(this, filter, options); }
    mutate(filter = {}, options = {}) { return this.write(filter, options); }

       /**
     * Merge db-level defaults, collection-level defaults, and per-operation options.
     * This mirrors native-driver behavior without leaking driver-only options into
     * MongoDB command documents.
     */
    _operationOptions(options = {}) {
        return mergeOperationOptions(this, options);
    }

    /**
     * Read operations inherit readConcern/readPreference but must not leak
     * write-only options into find/count/distinct/aggregate commands.
     */
    _readOptions(options = {}) {
        const resolved = this._operationOptions(options);
        return removeKeys(resolved, READ_OPERATION_STRIP_KEYS);
    }

    /**
     * Write operations inherit writeConcern/session/comment/etc. but avoid
     * forcing readConcern into write commands that do not accept it.
     */
    _writeOptions(options = {}) {
        const resolved = this._operationOptions(options);
        return removeKeys(resolved, WRITE_OPERATION_STRIP_KEYS);
    }

    /**
     * Extract protocol/driver execution options.
     * These are passed to MongoClient.executeCommand(), not embedded in commands.
     */
    _executionOptions(options = {}) {
        return pickExecutionOptions(options);
    }

    /**
     * Helper to execute commands on this collection context.
     */
    async execute(command, options = {}) {
        const resolvedOptions = this._operationOptions(options);
        const execOptions = this._executionOptions(resolvedOptions);

        return this.db.client.executeCommand(this.db.databaseName, command, execOptions);
    }

    // ==========================================
    // CRUD — Read
    // ==========================================

       find(filter = {}, options = {}) {
        const resolvedOptions = this._readOptions(options);
        return new FindCursor(
            this.db.client,
            `${this.db.databaseName}.${this.collectionName}`,
            filter,
            resolvedOptions
        );
    }

    async findOne(filter = {}, options = {}) {
        const cursor = this.find(filter, options).limit(1);
        const result = await cursor.next();
        await cursor.close();
        return result;
    }

    aggregate(pipeline, options = {}) {
        const ns = `${this.db.databaseName}.${this.collectionName}`;
        const resolvedOptions = this._readOptions(options);
        return new AggregationCursor(this.db.client, ns, pipeline, resolvedOptions);
    }

    async distinct(key, filter = {}, options = {}) {
        const resolvedOptions = this._readOptions(options);

        const cmd = {
            distinct: this.collectionName,
            key,
            query: filter,
        };

        assignDefined(cmd, resolvedOptions, DISTINCT_COMMAND_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));
        return res.values || [];
    }

    async countDocuments(filter = {}, options = {}) {
        const resolvedOptions = this._readOptions(options);

        const cmd = {
            count: this.collectionName,
            query: filter,
        };

        assignDefined(cmd, resolvedOptions, COUNT_COMMAND_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));
        return res.n ?? 0;
    }

    async estimatedDocumentCount(options = {}) {
        const resolvedOptions = this._readOptions(options);
        const cmd = { count: this.collectionName };
        assignDefined(cmd, resolvedOptions, ["readConcern", "comment", "maxTimeMS"]);
        const res = assertCommandOk(await this.execute(cmd, resolvedOptions), {
            dbName: this.dbName, collectionName: this.collectionName, commandName: "count",
        });
        return res.n ?? 0;
    }

    watch(pipeline = [], options = {}) {
        return new ChangeStream(this, pipeline, options);
    }

    // ==========================================
    // CRUD — Insert
    // ==========================================

    async insertOne(doc, options = {}) {
        const res = await this.insertMany([doc], options);
        return normalizeInsertOneResult(res.raw, res.insertedIds[0]);
    }

     async insertMany(docs, options = {}) {
        if (!Array.isArray(docs)) {
            throw new TypeError("Collection.insertMany(docs): docs must be an array.");
        }

        const resolvedOptions = this._writeOptions(options);

        const preparedDocs = docs.map((doc) => {
            if (!isObject(doc)) {
                throw new TypeError("Collection.insertMany(docs): every document must be an object.");
            }

            if (doc._id === undefined || doc._id === null) {
                doc._id = new ObjectId();
            }

            return doc;
        });

        const cmd = {
            insert: this.collectionName,
            ordered: resolvedOptions.ordered ?? true,
        };

        assignDefined(cmd, resolvedOptions, INSERT_COMMAND_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, {
            ...resolvedOptions,
            documents: preparedDocs,
            identifier: "documents",
        }));

        const insertedIds = {};
        preparedDocs.forEach((d, i) => (insertedIds[i] = d._id));

        return normalizeInsertManyResult(res, insertedIds, preparedDocs.length);
    }
      async bulkWrite(operations, options = {}) {
        const detailed = await this.bulkWriteDetailed(operations, options);
        // Compatibility: unordered v1 writes returned aggregate counts instead of
        // throwing after collecting per-item failures. Production/strict profiles
        // can opt into native-style failure with throwOnError.
        return detailed;
    }

    async bulkWriteDetailed(operations, options = {}) {
        const inheritedOptions = this._writeOptions(options);
        const normalized = normalizeBulkOperations(operations, ObjectId);
        const capabilities = this.client?.capabilities?.() || {};
        const plan = planBulkWrite(normalized, capabilities, inheritedOptions);
        const result = await executeBulkPlan(this, plan, inheritedOptions);
        const profile = this.client?.options?.profile || "compat";
        return finalizeBulkWriteResult(result, {
            throwOnError: inheritedOptions.throwOnError === true
              || (inheritedOptions.throwOnError !== false && profile !== "compat"),
        });
    }

    // ==========================================
    // CRUD — Update
    // ==========================================

    async updateOne(filter, update, options = {}) {
        return this._update(filter, update, { ...options, multi: false });
    }

    async updateMany(filter, update, options = {}) {
        assertDestructiveIntent({
            client: this.client,
            broad: isEmptyMongoFilter(filter),
            operation: 'updateMany',
            namespace: `${this.dbName}.${this.collectionName}`,
            intent: options.intent || options.destructiveIntent,
            allowAll: options.allowAll === true,
            policy: options.destructiveIntentPolicy,
        });
        return this._update(filter, update, { ...options, multi: true });
    }

    async replaceOne(filter, replacement, options = {}) {
        assertReplacementDocument(replacement);
        return this._update(filter, replacement, { ...options, multi: false });
    }

       async _update(filter, update, options = {}) {
        const resolvedOptions = this._writeOptions(options);

        const updateEntry = {
            q: filter,
            u: update,
            upsert: !!resolvedOptions.upsert,
            multi: !!resolvedOptions.multi,
        };

        assignDefined(updateEntry, resolvedOptions, UPDATE_ENTRY_OPTION_KEYS);

        const cmd = {
            update: this.collectionName,
            updates: [updateEntry],
            ordered: resolvedOptions.ordered ?? true,
        };

        assignDefined(cmd, resolvedOptions, UPDATE_COMMAND_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));

        return normalizeUpdateResult(res, {
            // Preserve the existing v1 matchedCount behavior in compat mode.
            compatibilityMatchedCount: this.client?.options?.profile === "compat",
        });
    }
    async findOneAndReplace(filter, replacement, options = {}) {
        assertReplacementDocument(replacement);
        return this.findOneAndUpdate(filter, replacement, options);
    }

    // ==========================================
    // CRUD — Delete
    // ==========================================

    async deleteOne(filter, options = {}) {
        return this._delete(filter, { ...options, limit: 1 });
    }

    async deleteMany(filter, options = {}) {
        assertDestructiveIntent({
            client: this.client,
            broad: isEmptyMongoFilter(filter),
            operation: 'deleteMany',
            namespace: `${this.dbName}.${this.collectionName}`,
            intent: options.intent || options.destructiveIntent,
            allowAll: options.allowAll === true,
            policy: options.destructiveIntentPolicy,
        });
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
        const resolvedOptions = this._writeOptions(options);

        const cmd = {
            findAndModify: this.collectionName,
            query: filter,
            remove: true,
        };

        if (resolvedOptions.sort !== undefined) cmd.sort = resolvedOptions.sort;
        assignFindAndModifyProjection(cmd, resolvedOptions);
        assignDefined(cmd, resolvedOptions, FIND_AND_MODIFY_DELETE_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));

        if (resolvedOptions.includeResultMetadata) return res;
        return res.value;
    }

      async _delete(filter, options = {}) {
        const resolvedOptions = this._writeOptions(options);

        const deleteEntry = {
            q: filter,
            limit: resolvedOptions.limit,
        };

        assignDefined(deleteEntry, resolvedOptions, DELETE_ENTRY_OPTION_KEYS);

        const cmd = {
            delete: this.collectionName,
            deletes: [deleteEntry],
            ordered: resolvedOptions.ordered ?? true,
        };

        assignDefined(cmd, resolvedOptions, DELETE_COMMAND_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));

        return normalizeDeleteResult(res);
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
        const resolvedOptions = this._writeOptions(options);

        const cmd = {
            findAndModify: this.collectionName,
            query: filter,
            update,
            new: wantsReturnAfter(resolvedOptions),
            upsert: !!resolvedOptions.upsert,
        };

        if (resolvedOptions.sort !== undefined) cmd.sort = resolvedOptions.sort;
        assignFindAndModifyProjection(cmd, resolvedOptions);
        assignDefined(cmd, resolvedOptions, FIND_AND_MODIFY_WRITE_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));

        if (resolvedOptions.includeResultMetadata) return res;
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
        const resolvedOptions = this._writeOptions(options);

        const cmd = {
            findAndModify: this.collectionName,
            ...resolvedOptions,
        };

        for (const key of DRIVER_EXECUTION_OPTION_KEYS) {
            delete cmd[key];
        }

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));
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
