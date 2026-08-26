
'use strict';

// src/rawmongo/orm/model.js

import BSON from "#bson";
import { QueryBuilder } from "./builder.js";
import { Validator } from "./validator.js";
import { deepClone, deepEqual, changedPaths, getPath, setPath } from "../utils/document.js";
import { getMongoContext } from "../context.js";
import { RawMongoConcurrencyError, RawMongoValidationError, RawMongoPostCommitError } from "../errors.js";
import {
    Relation, defineRelation, getRelationDefinition, createRelation, loadRelations, assignRelation, relations,
} from "./relations.js";

import { MongoClient } from '../driver/mongo_client.js';
import { ModelDefinition } from './model-definition.js';
import { ModelIdentityPlanner } from './identity-planner.js';
import { FieldProtector } from './field-protection.js';
import { WritePlan } from './write-plan.js';

const { ObjectId } = BSON;

const EMPTY_ARRAY = Object.freeze([]);

const kCollectionCache = Symbol("rawmongo.model.collectionCache");
const kAttrMetaCache = Symbol("rawmongo.model.attrMetaCache");
const kRegistered = Symbol("rawmongo.model.registered");
const kSchemaMetaCache = Symbol("rawmongo.model.schemaMetaCache");


const kHooks = Symbol("rawmongo.model.hooks");
const kModifiedPaths = Symbol("rawmongo.model.modifiedPaths");
const kAtomicOps = Symbol("rawmongo.model.atomicOps");
const kDatabaseScopedModels = Symbol("rawmongo.model.databaseScopedModels");
const kConnectionScopedModels = Symbol("rawmongo.model.connectionScopedModels");
const kOwnedClient = Symbol("rawmongo.model.ownedClient");
const kOwnedClientUrl = Symbol("rawmongo.model.ownedClientUrl");
const kOwnedClientPromise = Symbol("rawmongo.model.ownedClientPromise");
const kLocalScopes = Symbol("rawmongo.model.localScopes");

function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
}


function normalizeDatabaseName(name, fallback = null) {
    if (name === undefined || name === null || name === "") return fallback;

    const dbName = String(name).trim();

    if (!dbName || dbName.includes("\0")) {
        throw new Error("Database name must be a non-empty string without null bytes.");
    }

    return dbName;
}


function buildMongoDatabaseUrl(name, url = "mongodb://127.0.0.1:27017") {
    const dbName = normalizeDatabaseName(name);
    const rawUrl = String(url || "mongodb://127.0.0.1:27017").trim();

    if (!dbName) {
        throw new Error("Model.use(name): database name is required.");
    }

    if (/[/?#]/.test(dbName)) {
        throw new Error(`Invalid MongoDB database name '${dbName}'. Do not include '/', '?', or '#'.`);
    }

    let parsed;

    try {
        parsed = new URL(rawUrl);
    } catch {
        throw new Error(`Invalid MongoDB URL '${rawUrl}'.`);
    }

    if (parsed.protocol !== "mongodb:" && parsed.protocol !== "mongodb+srv:") {
        throw new Error(`Invalid MongoDB protocol '${parsed.protocol}'. Expected mongodb:// or mongodb+srv://.`);
    }

    parsed.pathname = `/${encodeURIComponent(dbName)}`;

    return parsed.toString();
}



export class Model {
    static _client = null;
    static _dbName = null;
    static _cache = null;
    static _manager = null;
    static connection = null;

    /**
     * Public database override for this model class.
     *
     * Example:
     *   class Product extends Model {
     *     static database = 'mama_africa_vip';
     *   }
     */
    static database = null;

    // Feature flags / conventions (mongoose-friendly, opt-in)
    static timestamps = false;
    static createdAt = "createdAt";
    static updatedAt = "updatedAt";

    static softDeletes = false;
    static deletedAt = "deletedAt";

    static strict = false;
    static serializeVirtuals = false;
    static proxify = false;

    // Optional custom casting map: { field: (value) => castedValue }
    static casts = null;

    // Serialization / mass-assignment controls. Defaults preserve current behavior.
    static fillable = null;
    static guarded = null;
    static hidden = null;
    static visible = null;
    static appends = null;

    // Enterprise data-safety features are opt-in and additive.
    static versionKey = null;
    static tenantKey = null;
    static primaryKey = "_id";
    static identityFields = null;
    static persistencePolicies = null;
    static fieldProtection = null;
    static globalScopes = null;
    static validatorStrategy = null;
    static schemaVersion = 1;

    // (internal) virtuals map
    static _virtuals = null;

    // Bumped whenever any Model (or subclass) calls setClient().
    // Used to invalidate hot-path caches without scanning subclasses.
    static _clientEpoch = 0;

    // Optional registry for polymorphic relationships (type -> ModelClass).
    // Shared across all subclasses.
    static _registry = new Map();

    // Cache for dynamically created morph models (dbName + collectionName -> DynamicModel).
    // Shared across all subclasses.
    static _dynamicMorphModels = new Map();

    constructor(data = {}, options = {}) {
        const ctor = this.constructor;
        const protector = ctor._fieldProtector || Model._fieldProtector || null;
        const fieldProtection = ctor.fieldProtection || null;
        const hydratedData = protector && fieldProtection?.auto === true
            ? protector.decryptDocument(data || {}, fieldProtection, { tenantId: options.tenantId ?? getMongoContext()?.tenantId })
            : (data || {});
        this._doc = hydratedData;
        this._original = deepClone(hydratedData);
        this._changes = null;
        this._id = this._doc?._id ?? null;

        const profile = options.profile || ctor?._client?.options?.profile || "compat";
        this._isNew = options.exists === true
            ? false
            : (options.exists === false ? true : (profile === "compat" ? !this._id : true));

        const tenantKey = ctor.tenantKey || ctor.tenancy?.key || null;
        const tenantId = getMongoContext()?.tenantId;
        if (this._isNew && tenantKey && tenantId !== undefined && tenantId !== null) {
            this._doc[tenantKey] = tenantId;
        }

        // Hook scratchpad (mongoose-like). Lazy-init to avoid overhead when unused.
        this.$locals = null;
        this._domainEvents = null;

        // Mutation tracking (opt-in: set()/atomic helpers)
        this[kModifiedPaths] = null;
        this[kAtomicOps] = null;

        // Opportunistically auto-register the class for polymorphic/discriminator lookups.
        if (ctor && ctor !== Model && ctor.name && ctor[kRegistered] !== true) {
            ctor[kRegistered] = true;
            if (!Model._registry.has(ctor.name)) {
                Model._registry.set(ctor.name, ctor);
            }
        }

        // Optional Proxy for mongoose-like dot access (opt-in per model)
        if (ctor && ctor.proxify === true) {
            return Model._proxifyInstance(this);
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

    static setFieldProtector(protector) {
        if (protector != null && !(protector instanceof FieldProtector)) throw new TypeError("Model.setFieldProtector() requires a FieldProtector.");
        this._fieldProtector = protector || null;
        ModelDefinition.invalidate(this);
        return this;
    }

    static fieldProtector() {
        return this._fieldProtector || Model._fieldProtector || null;
    }

    static protectDocument(document, options = {}) {
        const protector = options.protector || this.fieldProtector();
        if (!protector) return deepClone(document || {});
        return protector.protectDocument(document, this.fieldProtection || {}, { tenantId: options.tenantId ?? getMongoContext()?.tenantId, ...options });
    }

    static decryptDocument(document, options = {}) {
        const protector = options.protector || this.fieldProtector();
        if (!protector) return deepClone(document || {});
        return protector.decryptDocument(document, this.fieldProtection || {}, { tenantId: options.tenantId ?? getMongoContext()?.tenantId, ...options });
    }

    static blindIndex(field, value, options = {}) {
        const protector = options.protector || this.fieldProtector();
        if (!protector) throw new Error("Model.blindIndex() requires a FieldProtector.");
        const policy = this.fieldProtection?.fields?.[field] || this.fieldProtection?.[field] || {};
        return protector.blindIndex(value, { ...policy, path: field, tenantId: options.tenantId ?? getMongoContext()?.tenantId });
    }

    static setManager(manager) {
        this._manager = manager || null;
        Model._clientEpoch = (Model._clientEpoch + 1) | 0;
        this[kCollectionCache] = null;
        return this;
    }

    static useValidator(strategy) {
        this.validatorStrategy = strategy;
        this.invalidateDefinition();
        return this;
    }

    static _extension(kind, name) {
        if (!name) return null;
        const client = this._client || Model._client;
        return client?.extensions?.[kind]?.get?.(String(name)) || null;
    }

    static useRegisteredValidator(name) {
        if (!this._extension("validators", name)) {
            throw new Error(`RawMongo validator strategy '${name}' is not registered.`);
        }
        this.validatorStrategy = String(name);
        this.invalidateDefinition();
        return this;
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

    /** Define a named, batch-eager-loadable relationship. */
    static relation(name, definitionOrResolver) {
        if (arguments.length === 1) return getRelationDefinition(this, name);
        defineRelation(this, name, definitionOrResolver);
        this.invalidateDefinition();
        return this;
    }

    static defineRelation(name, definitionOrResolver) {
        return this.relation(name, definitionOrResolver);
    }

    static relationDefinition(name) {
        return getRelationDefinition(this, name);
    }

    static get relations() {
        return relations;
    }

    static _scopeRegistry() {
        if (!Object.prototype.hasOwnProperty.call(this, kLocalScopes)) {
            const inherited = Object.getPrototypeOf(this)?.[kLocalScopes];
            this[kLocalScopes] = new Map(inherited instanceof Map ? inherited : []);
        }
        return this[kLocalScopes];
    }

    /** Define a Laravel-style local scope: Model.defineScope('active', qb => qb.where(...)). */
    static defineScope(name, callback, options = {}) {
        const key = String(name || "").trim();
        if (!key || typeof callback !== "function") {
            throw new TypeError("Model.defineScope(name, callback) expects a non-empty name and function.");
        }
        const registry = this._scopeRegistry();
        if (registry.has(key) && options.replace !== true) throw new Error(`Model scope '${key}' already exists.`);
        registry.set(key, callback);
        this.invalidateDefinition();
        return this;
    }

    static resolveScope(name) { return this._scopeRegistry().get(String(name || "")) || null; }
    static hasScope(name) { return this._scopeRegistry().has(String(name || "")); }
    static withoutScope(name) {
        const removed = this._scopeRegistry().delete(String(name || ""));
        if (removed) this.invalidateDefinition();
        return this;
    }
    static scope(name, ...args) { return this.query().scope(name, ...args); }

    /** Compile the immutable model contract shared by runtime, Studio and types. */
    static describe(options = {}) {
        return ModelDefinition.compile(this, options);
    }

    static compileDefinition(options = {}) {
        return this.describe(options);
    }

    static invalidateDefinition() {
        ModelDefinition.invalidate(this);
        return this;
    }

    // ==========================================
    // Schema hooks (optional override)
    // ==========================================

    static get schema() {
        return null; // By default, schemaless
    }
    // ------------------------------------------
    // Schema meta (casting, populate inference)
    // ------------------------------------------

    static _schemaMeta() {
        const schema = this.schema;
        if (!schema) return null;

        const cached = this[kSchemaMetaCache];
        if (cached && cached.schema === schema) return cached.meta;

        const compiled = Validator.compile(schema);

        const meta = {
            schema,
            compiled,
            rules: compiled ? compiled.rules : null,
            pathSet: compiled ? compiled.pathSet : null,
            queryCasters: Object.create(null),
        };

        const customCasts =
            this.casts && typeof this.casts === "object" ? this.casts : null;

        if (compiled && compiled.entries) {
            const entries = compiled.entries;
            for (let i = 0; i < entries.length; i++) {
                const { path, rule } = entries[i];

                // Allow custom overrides: Model.casts = { field: (v) => ... }
                const configuredCast = customCasts ? customCasts[path] : null;
                let caster = typeof configuredCast === "function"
                    ? configuredCast
                    : (typeof configuredCast === "string" ? this._extension("casts", configuredCast) : null);

                if (!caster) {
                    // For arrays, cast query values to element type.
                    const baseRule = rule && rule.type === Array && rule.of ? rule.of : rule;
                    caster = this._makeQueryCaster(baseRule);
                }

                if (caster) meta.queryCasters[path] = caster;
            }
        }

        this[kSchemaMetaCache] = { schema, meta };
        return meta;
    }

    static _makeQueryCaster(rule) {
        if (!rule || !rule.type) return null;

        const type = rule.type;

        // ObjectId
        if (type === ObjectId) {
            return (v) => {
                if (v instanceof ObjectId) return v;
                if (typeof v === "string" && v.length === 24 && ObjectId.isValid(v)) {
                    return new ObjectId(v);
                }
                return v;
            };
        }

        // Number
        if (type === Number) {
            return (v) => {
                if (typeof v === "number") return v;
                if (typeof v === "string") {
                    const s = v.trim();
                    if (!s) return v;
                    const n = Number(s);
                    return Number.isFinite(n) ? n : v;
                }
                return v;
            };
        }

        // Boolean
        if (type === Boolean) {
            return (v) => {
                if (typeof v === "boolean") return v;
                if (v === 1 || v === 0) return Boolean(v);
                if (typeof v === "string") {
                    const s = v.trim().toLowerCase();
                    if (s === "true" || s === "1") return true;
                    if (s === "false" || s === "0") return false;
                }
                return v;
            };
        }

        // Date
        if (type === Date) {
            return (v) => {
                if (v instanceof Date) return v;
                if (typeof v === "string" || typeof v === "number") {
                    const d = new Date(v);
                    return Number.isNaN(d.getTime()) ? v : d;
                }
                return v;
            };
        }

        // String (+ transforms)
        if (type === String) {
            const trim = !!rule.trim;
            const lowercase = !!rule.lowercase;
            const uppercase = !!rule.uppercase;

            if (!trim && !lowercase && !uppercase) {
                return (v) => (typeof v === "string" ? v : v);
            }

            return (v) => {
                if (typeof v !== "string") return v;
                let s = v;
                if (trim) s = s.trim();
                if (lowercase) s = s.toLowerCase();
                if (uppercase) s = s.toUpperCase();
                return s;
            };
        }

        return null;
    }

    static _schemaRule(path) {
        if (!path) return null;
        const meta = this._schemaMeta();
        return meta && meta.rules ? meta.rules[String(path)] : null;
    }

    static _queryCaster(path) {
        if (!path) return null;
        const meta = this._schemaMeta();
        return meta && meta.queryCasters ? meta.queryCasters[String(path)] : null;
    }

    static _isSchemaPath(path) {
        if (!path) return false;

        const key = String(path);

        // Virtuals
        if (this._virtuals && this._virtuals.has(key)) return true;

        const meta = this._schemaMeta();
        return !!(meta && meta.pathSet && meta.pathSet.has(key));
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
        const manager = this._manager || Model._manager;
        const ambientConnection = getMongoContext()?.connectionName || null;
        const connectionName = this.connection || ambientConnection;
        if (manager && connectionName) return manager.client(connectionName);
        if (manager && manager.has?.(manager.defaultConnection)) {
            try { return manager.client(manager.defaultConnection); } catch {}
        }
        const client = this._client || Model._client;
        if (!client) throw new Error("Database client not set. Call Model.setClient(client) or Model.setManager(manager).");
        return client;
    }

       static _resolveDbName() {
        // Intentionally allows undefined, because MongoClient.db(undefined)
        // resolves to the URL dbName (or 'test') internally.
        return this.database || this._dbName;
    }



        /**
     * Get the resolved database name for this model.
     */
    static getDatabaseName() {
        return this._resolveDbName();
    }

    /**
     * Permanently bind this model class to a database.
     *
     * Good for:
     *   - model-level database separation
     *   - scripts
     *   - apps with one DB per model/domain
     *
     * Be careful using this per request in a multi-tenant HTTP app, because it mutates
     * the model class globally. For request-safe tenant usage, prefer onDatabase().
     */
    static setDatabase(name) {
        const dbName = normalizeDatabaseName(name);

        this.database = dbName;
        this._dbName = dbName;

        // Drop this class's cached collection handle so the next query resolves
        // against the new database.
        this[kCollectionCache] = null;
        ModelDefinition.invalidate(this);

        return this;
    }


      /**
     * Connect this Model/ORM to a MongoDB server and select a database.
     *
     * Developer-friendly:
     *   Product.use('mama_africa_vip');
     *   await Product.create({...});
     *
     * Fully safe:
     *   Product.use('mama_africa_vip');
     *   await Product.ready();
     *
     * Notes:
     * - This creates/owns a MongoClient.
     * - For RawNode apps, prefer the RawMongoServiceProvider.
     * - For request-level multi-tenancy, prefer Product.onDatabase(name)
     *   after the application-level client has already been connected.
     */
    static use(name, url = "mongodb://127.0.0.1:27017", options = {}) {
        const dbName = normalizeDatabaseName(name);
        const mongoUrl = buildMongoDatabaseUrl(dbName, url);

        const existing = this[kOwnedClient];

        if (existing && this[kOwnedClientUrl] === mongoUrl) {
            this.setDatabase(dbName);
            this.setClient(existing);
            Model.setClient(existing);
            return this;
        }

        const client = new MongoClient(mongoUrl, options);

        this.setDatabase(dbName);
        this.setClient(client);

        // Keep global Model wiring too, so related models work in simple scripts.
        Model.setClient(client);

        this[kOwnedClient] = client;
        this[kOwnedClientUrl] = mongoUrl;

        const connectPromise = client.connect()
            .then((connectedClient) => {
                this.setClient(connectedClient);
                Model.setClient(connectedClient);
                return connectedClient;
            })
            .catch((err) => {
                if (this[kOwnedClient] === client) {
                    this[kOwnedClient] = null;
                    this[kOwnedClientUrl] = null;
                    this[kOwnedClientPromise] = null;
                }

                throw err;
            });

        // Store the promise so Product.ready() and Product.disconnect()
        // can coordinate with the in-flight connection.
        this[kOwnedClientPromise] = connectPromise;

        // Avoid unhandled rejection if the app uses Product.use('db') and the
        // first awaited query happens later.
        connectPromise.catch(() => {});

        return this;
    }

    static useDB(name, url = "mongodb://127.0.0.1:27017", options = {}) {
        return this.use(name, url, options);
    }

    /**
     * Wait for the client created by Model.use()/Model.useDB().
     */
    static async ready() {
        const promise = this[kOwnedClientPromise];

        if (promise) {
            await promise;
        }

        const client = this._client || Model._client;

        if (client?.s?.connectPromise) {
            await client.s.connectPromise;
        }

        return this;
    }

    /**
     * Close the client created by Model.use()/Model.useDB().
     */
    static async disconnect() {
        const client = this[kOwnedClient];

        if (this[kOwnedClientPromise]) {
            try {
                await this[kOwnedClientPromise];
            } catch {
                // ignore failed connection while disconnecting
            }
        }

        if (client && typeof client.close === "function") {
            await client.close();
        }

        if (this._client === client) {
            this._client = null;
        }

        if (Model._client === client) {
            Model._client = null;
        }

        this[kOwnedClient] = null;
        this[kOwnedClientUrl] = null;
        this[kOwnedClientPromise] = null;
        this[kCollectionCache] = null;

        Model._clientEpoch = (Model._clientEpoch + 1) | 0;

        return this;
    }

    static closeConnection() {
        return this.disconnect();
    }

    /**
     * Alias for setDatabase(), inspired by shell/ORM ergonomics.
     */
    static useDatabase(name) {
        return this.setDatabase(name);
    }

    /** Request-safe connection-scoped model without process-global mutation. */
    static onConnection(name, options = {}) {
        const connectionName = String(name || "").trim();
        if (!connectionName || connectionName.includes("\0")) throw new Error("Model.onConnection(name) requires a valid connection name.");
        let cache = this[kConnectionScopedModels];
        if (!cache) { cache = new Map(); this[kConnectionScopedModels] = cache; }
        const manager = options.manager || this._manager || Model._manager || null;
        const key = `${connectionName}:${manager ? "managed" : "static"}`;
        if (cache.has(key)) return cache.get(key);
        const Parent = this;
        const className = Parent.name || "ConnectionScopedModel";
        const ScopedModel = { [className]: class extends Parent {} }[className];
        ScopedModel.connection = connectionName;
        ScopedModel._manager = manager;
        ScopedModel[kCollectionCache] = null;
        cache.set(key, ScopedModel);
        return ScopedModel;
    }

    /**
     * Request-safe database-scoped model.
     *
     * This returns a cached subclass bound to the selected database, without mutating
     * the base model class.
     *
     * Example:
     *   const TenantProduct = Product.onDatabase('tenant_001');
     *   await TenantProduct.create({...});
     */
    static onDatabase(name) {
        const dbName = normalizeDatabaseName(name);

        let cache = this[kDatabaseScopedModels];

        if (!cache) {
            cache = new Map();
            this[kDatabaseScopedModels] = cache;
        }

        const cached = cache.get(dbName);

        if (cached) return cached;

        const Parent = this;
        const className = Parent.name || "DatabaseScopedModel";

        // Anonymous class gets an inferred name from the object property.
        // This preserves relationship conventions that use constructor.name.
        const ScopedModel = {
            [className]: class extends Parent {},
        }[className];

        ScopedModel.database = dbName;
        ScopedModel._dbName = dbName;
        ScopedModel[kCollectionCache] = null;

        cache.set(dbName, ScopedModel);

        return ScopedModel;
    }

    /**
     * Return the raw Db for this model's selected database.
     */
    static rawDb(name = undefined) {
        const client = this._resolveClient();
        const dbName = normalizeDatabaseName(name, this._resolveDbName());
        return client.db(dbName);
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
        this[kSchemaMetaCache] = null;
        ModelDefinition.invalidate(this);

        if (options.hooks === true) {
            this[kHooks] = null;
        }

        // Optional global clears
        if (options.global === true) {
            Model._registry.clear();
            Model._dynamicMorphModels.clear();
        }
    }

    // ==========================================

    // ------------------------------------------
    // Middleware / Hooks (mongoose-like)
    // ------------------------------------------

    static _ensureHookStore() {
        // Ensure an OWN hook store for this class (does not mutate parent class hooks).
        if (!Object.prototype.hasOwnProperty.call(this, kHooks) || !this[kHooks]) {
            this[kHooks] = {
                pre: Object.create(null),
                post: Object.create(null),
            };
        }
        return this[kHooks];
    }

    static pre(op, fn) {
        if (!op || typeof fn !== "function") return this;
        const store = this._ensureHookStore();
        const key = String(op);
        const arr = store.pre[key] || (store.pre[key] = []);
        arr.push(fn);
        this.invalidateDefinition();
        return this;
    }

    static post(op, fn) {
        if (!op || typeof fn !== "function") return this;
        const store = this._ensureHookStore();
        const key = String(op);
        const arr = store.post[key] || (store.post[key] = []);
        arr.push(fn);
        this.invalidateDefinition();
        return this;
    }

    static hookSummary() {
        const summary = { pre: Object.create(null), post: Object.create(null) };
        const chain = [];
        let cls = this;
        while (cls && cls !== Function.prototype) {
            if (Object.prototype.hasOwnProperty.call(cls, kHooks) && cls[kHooks]) chain.push(cls[kHooks]);
            cls = Object.getPrototypeOf(cls);
        }
        chain.reverse();
        for (const store of chain) {
            for (const stage of ['pre', 'post']) {
                for (const [operation, handlers] of Object.entries(store?.[stage] || {})) {
                    summary[stage][operation] = (summary[stage][operation] || 0) + (Array.isArray(handlers) ? handlers.length : 0);
                }
            }
        }
        return Object.freeze({
            pre: Object.freeze({ ...summary.pre }),
            post: Object.freeze({ ...summary.post }),
        });
    }

    static async _runHooks(stage, op, ctx) {
        // Fast path: if nobody defined hooks anywhere, do nothing.
        // We need to check the prototype chain because hooks can be defined on Model base.
        const chain = [];
        let cls = this;

        while (cls && cls !== Function.prototype) {
            if (Object.prototype.hasOwnProperty.call(cls, kHooks) && cls[kHooks]) {
                chain.push(cls);
            }
            cls = Object.getPrototypeOf(cls);
        }

        if (chain.length === 0) return;

        // Pre: base -> derived, Post: derived -> base
        if (stage === "pre") chain.reverse();

        for (let c = 0; c < chain.length; c++) {
            const store = chain[c][kHooks];
            if (!store) continue;

            const bucket = stage === "pre" ? store.pre : store.post;
            const fns = bucket ? bucket[op] : null;
            if (!fns || fns.length === 0) continue;

            for (let i = 0; i < fns.length; i++) {
                const fn = fns[i];
                if (typeof fn !== "function") continue;

                // Mongoose-style: callback middleware when (next) is present
                if (fn.length >= 1) {
                    await new Promise((resolve, reject) => {
                        try {
                            fn.call(ctx, (err) => (err ? reject(err) : resolve()));
                        } catch (e) {
                            reject(e);
                        }
                    });
                    continue;
                }

                // Promise/async middleware
                await fn.call(ctx);
            }
        }
    }

    static plugin(pluginFn, options = undefined) {
        if (typeof pluginFn !== "function") return this;
        pluginFn(this, options);
        this.invalidateDefinition();
        return this;
    }

    // ------------------------------------------
    // Virtuals (mongoose-like)
    // ------------------------------------------

    static _invalidateAttrMeta(key) {
        const cache = this[kAttrMetaCache];
        if (cache && cache instanceof Map) cache.delete(key);
    }

    static virtual(name) {
        if (!name) throw new Error("virtual(name) requires a name");
        if (!this._virtuals) this._virtuals = new Map();

        const key = String(name);
        let v = this._virtuals.get(key);
        if (!v) {
            v = {};
            this._virtuals.set(key, v);
        }

        const self = this;
        const api = {
            get(fn) {
                v.get = fn;
                self._invalidateAttrMeta(key);
                self.invalidateDefinition();
                return api;
            },
            set(fn) {
                v.set = fn;
                self._invalidateAttrMeta(key);
                self.invalidateDefinition();
                return api;
            },
        };

        return api;
    }

    // ------------------------------------------
    // Proxies (mongoose-like dot access)
    // ------------------------------------------

    static _proxifyInstance(instance) {
        return new Proxy(instance, {
            get(target, prop, receiver) {
                if (typeof prop !== "string") return Reflect.get(target, prop, receiver);
                if (prop in target) return Reflect.get(target, prop, receiver);

                const doc = target._doc;
                if (doc && Object.prototype.hasOwnProperty.call(doc, prop)) {
                    return target.get(prop);
                }

                const ctor = target.constructor;
                if (ctor && typeof ctor._isSchemaPath === "function" && ctor._isSchemaPath(prop)) {
                    return target.get(prop);
                }

                return undefined;
            },
            set(target, prop, value, receiver) {
                if (typeof prop !== "string") return Reflect.set(target, prop, value, receiver);
                if (prop in target) return Reflect.set(target, prop, value, receiver);

                // Always treat underscored / $-prefixed props as real instance props.
                if (prop[0] === "_" || prop[0] === "$") {
                    return Reflect.set(target, prop, value, receiver);
                }

                const ctor = target.constructor;
                const doc = target._doc;

                // Strict schema: only known schema paths (or existing doc keys) are treated as doc paths.
                const hasSchema = ctor && ctor.schema;
                const strict = ctor && ctor.strict === true;

                if (
                    hasSchema &&
                    strict &&
                    !(typeof ctor._isSchemaPath === "function" && ctor._isSchemaPath(prop)) &&
                    !(doc && Object.prototype.hasOwnProperty.call(doc, prop))
                ) {
                    return Reflect.set(target, prop, value, receiver);
                }

                // Default behavior (mongoose-like): assignment writes to document
                target.set(prop, value);
                return true;
            },
            has(target, prop) {
                if (prop in target) return true;
                if (typeof prop === "string") {
                    const doc = target._doc;
                    if (doc && Object.prototype.hasOwnProperty.call(doc, prop)) return true;

                    const ctor = target.constructor;
                    if (ctor && typeof ctor._isSchemaPath === "function" && ctor._isSchemaPath(prop))
                        return true;
                }
                return false;
            },
        });
    }

    // Fluent Query Builder
    // ==========================================

    static query() {
        return new QueryBuilder(this._collection(), this, this._cacheEngine());
    }

    static where(...args) {
        return this.query().where(...args);
    }

    /** Start a fluent mutation plan bound to this model's collection. */
    static write(filter = {}, options = {}) {
        return new WritePlan(this._collection(), filter, options);
    }

    static mutate(filter = {}, options = {}) { return this.write(filter, options); }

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

    validate(options = {}) {
        const ctor = this.constructor;
        const schema = ctor.schema;
        if (!schema) return true;

        const strict = options.strict !== undefined ? !!options.strict : !!ctor.strict;
        const cast = options.cast !== undefined ? !!options.cast : true;
        const strategyRef = options.validator || ctor.validatorStrategy;
        const strategy = typeof strategyRef === "string"
            ? ctor._extension("validators", strategyRef)
            : strategyRef;

        if (strategyRef && !strategy) throw new Error(`RawMongo validator strategy '${strategyRef}' is not registered.`);

        if (strategy) {
            const fn = typeof strategy === "function" ? strategy : (strategy.validateSync || strategy.validate);
            if (typeof fn === "function") {
                const result = fn.call(strategy, this._doc, schema, {
                    ...options, profile: options.profile || ctor._client?.options?.profile || "compat",
                    mutate: true, strict, cast,
                });
                if (result && typeof result.then === "function") throw new Error("Async validator strategy used from validate(); call validateAsync().");
                if (result && typeof result === "object") this._doc = result.value || result.data || result;
                this._id = this._doc?._id ?? this._id;
                return true;
            }
        }

        this._doc = Validator.validate(this._doc, schema, {
            ...options, profile: options.profile || ctor._client?.options?.profile || "compat",
            mutate: true, strict, cast,
        });
        this._id = this._doc?._id ?? this._id;
        return true;
    }

    async validateAsync(options = {}) {
        const ctor = this.constructor;
        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;

        await ctor._runHooks("pre", "validate", this);
        const schema = ctor.schema;
        const strategyRef = options.validator || ctor.validatorStrategy;
        const strategy = typeof strategyRef === "string"
            ? ctor._extension("validators", strategyRef)
            : strategyRef;
        if (strategyRef && !strategy) throw new Error(`RawMongo validator strategy '${strategyRef}' is not registered.`);
        if (schema && strategy) {
            const fn = typeof strategy === "function" ? strategy : (strategy.validateAsync || strategy.validate);
            if (typeof fn === "function") {
                const result = await fn.call(strategy, this._doc, schema, {
                    ...options, profile: options.profile || ctor._client?.options?.profile || "compat", mutate: true,
                    strict: options.strict !== undefined ? !!options.strict : !!ctor.strict,
                    cast: options.cast !== false,
                });
                if (result && typeof result === "object") this._doc = result.value || result.data || result;
            } else this.validate(options);
        } else if (schema) {
            this._doc = await Validator.validateAsync(this._doc, schema, {
                ...options, profile: options.profile || ctor._client?.options?.profile || "compat", mutate: true,
                strict: options.strict !== undefined ? !!options.strict : !!ctor.strict,
                cast: options.cast !== false,
            });
        }
        this._id = this._doc?._id ?? this._id;
        await ctor._runHooks("post", "validate", this);
        return true;
    }

    _identityPlanner(options = {}) {
        return new ModelIdentityPlanner(this, options);
    }

    _buildIdentityFilter(options = {}) {
        return this._identityPlanner(options).build(options);
    }

    _assertPersistenceResult(result, plan, options = {}) {
        return this._identityPlanner(options).assertResult(result, plan, options);
    }

    async _runCommittedHook(operation, payload = this) {
        try {
            await this.constructor._runHooks("post", operation, this);
        } catch (error) {
            throw new RawMongoPostCommitError(
                `${this.constructor.name}.${operation} committed, but a post-${operation} hook failed: ${error?.message || error}`,
                {
                    cause: error,
                    result: payload,
                    commandName: operation,
                    dbName: this.constructor._resolveDbName(),
                    collectionName: this.constructor.collectionName,
                    tenantId: getMongoContext()?.tenantId ?? null,
                    details: { model: this.constructor.name, id: this._doc?._id ?? null, hook: `post:${operation}` },
                },
            );
        }
    }

    // ==========================================
    // Instance CRUD
    // ==========================================

    static async create(attributes = {}, options = {}) {
        const instance = new this(attributes, { exists: false });
        await instance.save(options);
        return instance;
    }

    async save(options = {}) {
        const ctor = this.constructor;

        // Expose options to hooks
        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;

        // Validation (opt-out via { validate: false })
        if (options.validate !== false) {
            await this.validateAsync(options);
        }

        const now = ctor.timestamps ? new Date() : null;

        // Apply timestamps on the in-memory doc (mongoose-like)
        if (now) {
            const createdAt = ctor.createdAt || "createdAt";
            const updatedAt = ctor.updatedAt || "updatedAt";
            if (this._isNew && this._doc[createdAt] === undefined) this._doc[createdAt] = now;
            this._doc[updatedAt] = now;
        }

        const identityPlanner = this._identityPlanner(options);
        identityPlanner.prepareNewDocument(options);
        const tenantKey = identityPlanner.tenantField();
        const versionKey = identityPlanner.versionField();
        if (this._isNew && versionKey && this._doc[versionKey] === undefined) this._doc[versionKey] = 0;

        await ctor._runHooks("pre", "save", this);
        this._assertImmutableChanges(options);
        const col = this._getCollection();

        if (!this._isNew) {
            if (!this._doc?._id) throw new Error("Cannot update an existing model without _id.");
            const update = this._buildUpdate(now, options);
            if (update) {
                const identityPlan = identityPlanner.build({
                    ...options,
                    operation: "save",
                    includeTenant: true,
                    includeVersion: true,
                    deletedState: ctor.softDeletes ? "active" : "any",
                });
                const filter = identityPlan.filter;
                const expectedVersion = identityPlan.expectedVersion;
                if (versionKey) update.$inc = { ...(update.$inc || {}), [versionKey]: 1 };
                const protector = ctor.fieldProtector?.();
                const persistenceUpdate = protector && ctor.fieldProtection?.auto === true
                    ? protector.protectUpdate(update, ctor.fieldProtection, { tenantId: getMongoContext()?.tenantId ?? this._doc?.[tenantKey] })
                    : update;
                const persisted = await col.updateOne(filter, persistenceUpdate, options);
                identityPlanner.assertResult(persisted, identityPlan, { verb: "updated" });
                if (versionKey) this._doc[versionKey] = expectedVersion + 1;
            }
        } else {
            const protector = ctor.fieldProtector?.();
            const persistenceDocument = protector && ctor.fieldProtection?.auto === true
                ? protector.protectDocument(this._doc, ctor.fieldProtection, { tenantId: getMongoContext()?.tenantId ?? this._doc?.[tenantKey] })
                : this._doc;
            const result = await col.insertOne(persistenceDocument, options);
            if (result && result.insertedId) {
                this._doc._id = result.insertedId;
                this._id = result.insertedId;
            }
            this._isNew = false;
        }

        this._changes = Object.create(null);
        for (const path of changedPaths(this._doc || {}, this._original || {})) {
            this._changes[path] = deepClone(getPath(this._doc, path));
        }

        this._clearMutationState();
        this._original = deepClone(this._doc || {});

        await this._runCommittedHook("save", this);

        return this;
    }

    async delete(options = {}) {
        if (!this._doc || !this._doc._id) return false;

        const ctor = this.constructor;
        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;

        await ctor._runHooks("pre", "delete", this);
        const col = this._getCollection();
        const planner = this._identityPlanner(options);

        if (ctor.softDeletes) {
            const field = ctor.deletedAt || "deletedAt";
            const now = new Date();
            const plan = planner.build({
                ...options,
                operation: "softDelete",
                includeTenant: true,
                includeVersion: true,
                deletedState: "active",
            });
            this._doc[field] = now;
            const update = { $set: { [field]: now } };

            if (ctor.timestamps) {
                const updatedAt = ctor.updatedAt || "updatedAt";
                this._doc[updatedAt] = now;
                update.$set[updatedAt] = now;
            }
            if (plan.versionField) update.$inc = { [plan.versionField]: 1 };

            const persisted = await col.updateOne(plan.filter, update, options);
            planner.assertResult(persisted, plan, { verb: "soft-deleted" });
            if (plan.versionField) this._doc[plan.versionField] = plan.expectedVersion + 1;
            this._original = deepClone(this._doc || {});
            await this._runCommittedHook("delete", this);
            return true;
        }

        const plan = planner.build({
            ...options,
            operation: "delete",
            includeTenant: true,
            includeVersion: true,
            deletedState: "any",
        });
        const persisted = await col.deleteOne(plan.filter, options);
        planner.assertResult(persisted, plan, { verb: "deleted" });
        await this._runCommittedHook("delete", this);
        return true;
    }

    async forceDelete(options = {}) {
        if (!this._doc || !this._doc._id) return false;

        const ctor = this.constructor;
        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;

        await ctor._runHooks("pre", "forceDelete", this);
        const planner = this._identityPlanner(options);
        const plan = planner.build({
            ...options,
            operation: "forceDelete",
            includeTenant: true,
            includeVersion: true,
            deletedState: "any",
        });
        const persisted = await this._getCollection().deleteOne(plan.filter, options);
        planner.assertResult(persisted, plan, { verb: "force-deleted" });
        await this._runCommittedHook("forceDelete", this);
        return true;
    }

    async restore(options = {}) {
        const ctor = this.constructor;
        if (!ctor.softDeletes) throw new Error("restore() requires Model.softDeletes = true");
        if (!this._doc || !this._doc._id) return false;

        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;
        await ctor._runHooks("pre", "restore", this);

        const planner = this._identityPlanner(options);
        const plan = planner.build({
            ...options,
            operation: "restore",
            includeTenant: true,
            includeVersion: true,
            deletedState: "deleted",
        });
        const field = ctor.deletedAt || "deletedAt";
        const now = new Date();
        this._doc[field] = null;
        const update = { $set: { [field]: null } };

        if (ctor.timestamps) {
            const updatedAt = ctor.updatedAt || "updatedAt";
            this._doc[updatedAt] = now;
            update.$set[updatedAt] = now;
        }
        if (plan.versionField) update.$inc = { [plan.versionField]: 1 };

        const persisted = await this._getCollection().updateOne(plan.filter, update, options);
        planner.assertResult(persisted, plan, { verb: "restored" });
        if (plan.versionField) this._doc[plan.versionField] = plan.expectedVersion + 1;
        this._original = deepClone(this._doc || {});
        await this._runCommittedHook("restore", this);
        return true;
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

        // Virtuals (mongoose-like)
        const virtuals = this._virtuals;
        if (virtuals && virtuals.has(key)) {
            const v = virtuals.get(key);
            const getter =
                v && typeof v.get === "function"
                    ? function () {
                          return v.get.call(this);
                      }
                    : null;
            const setter =
                v && typeof v.set === "function"
                    ? function (val) {
                          return v.set.call(this, val);
                      }
                    : null;

            const meta = { getter, setter };
            cache.set(key, meta);
            return meta;
        }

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
        const value = String(key).includes(".") ? getPath(this._doc, key) : this._doc[key];
        if (meta.getter) return meta.getter.call(this, value);
        return value;
    }

    /**
     * Set a value (supports Mutators).
     * e.g. set('password', 'secret') -> calls setPasswordAttribute('secret')
     */
    set(key, value) {
        const rule = typeof this.constructor._schemaRule === "function" ? this.constructor._schemaRule(key) : null;
        if (!this._isNew && rule?.immutable === true && !deepEqual(this.get(key), value)) {
            const profile = this.constructor._client?.options?.profile || "compat";
            if (profile === "compat") throw new Error(`Field '${key}' is immutable.`);
            throw new RawMongoValidationError(`Validation Error: immutable field '${key}' cannot be changed.`, {
                errors: [{ path: key, code: "RAWMONGO_IMMUTABLE_FIELD", message: `Field '${key}' is immutable.` }],
                details: { path: key, model: this.constructor.name },
                phase: "validation",
            });
        }
        const meta = this.constructor._attributeMeta(key, this);
        if (meta.setter) meta.setter.call(this, value);
        else if (String(key).includes(".")) setPath(this._doc, key, value);
        else this._doc[key] = value;

        if (key === "_id") {
            this._id = this._doc._id || null;
            if (!this._id) this._isNew = true;
            return this;
        }

        this._markModified(key);
        return this;
    }

    // ----------------------------------------------------
    // Mongoose-style document conveniences (opt-in)
    // ----------------------------------------------------

    get isNew() {
        return !!this._isNew;
    }

    get id() {
        return this._id ? String(this._id) : null;
    }

    toObject() {
        return this.toJSON();
    }

    _markModified(path) {
        if (!path || path === "_id") return;
        let set = this[kModifiedPaths];
        if (!set) {
            set = new Set();
            this[kModifiedPaths] = set;
        }
        set.add(path);
    }

    markModified(path) {
        this._markModified(path);
        return this;
    }

    isModified(path = null) {
        if (path) {
            const set = this[kModifiedPaths];
            return !!set?.has(path) || !deepEqual(getPath(this._doc, path), getPath(this._original, path));
        }
        return this.modifiedPaths().length > 0;
    }

    modifiedPaths() {
        const output = new Set(changedPaths(this._doc || {}, this._original || {}));
        for (const path of this[kModifiedPaths] || []) output.add(path);
        return Array.from(output);
    }

    directModifiedPaths() {
        return this[kModifiedPaths] ? Array.from(this[kModifiedPaths]) : [];
    }

    _clearMutationState() {
        this[kModifiedPaths] = null;
        this[kAtomicOps] = null;
    }

    _atomic(op) {
        let atomics = this[kAtomicOps];
        if (!atomics) {
            atomics = Object.create(null);
            this[kAtomicOps] = atomics;
        }
        let bucket = atomics[op];
        if (!bucket) {
            bucket = Object.create(null);
            atomics[op] = bucket;
        }
        return bucket;
    }

    _hasAtomicConflict(atomics, path) {
        for (const op in atomics) {
            if (op === "$set") continue;
            const bucket = atomics[op];
            if (bucket && Object.prototype.hasOwnProperty.call(bucket, path)) return true;
        }
        return false;
    }

    _assertImmutableChanges(options = {}) {
        if (this._isNew) return;
        const ctor = this.constructor;
        const profile = options.profile || ctor._client?.options?.profile || "compat";
        if (profile === "compat" && options.enforceImmutable !== true) return;
        const compiled = ctor._schemaMeta()?.compiled;
        if (!compiled?.entries) return;
        for (const { path, rule } of compiled.entries) {
            if (rule?.immutable !== true) continue;
            if (!deepEqual(getPath(this._doc, path), getPath(this._original, path))) {
                throw new RawMongoValidationError(`Validation Error: immutable field '${path}' cannot be changed.`, {
                    errors: [{ path, code: "RAWMONGO_IMMUTABLE_FIELD", message: `Field '${path}' is immutable.` }],
                    details: { path, model: ctor.name },
                    phase: "validation",
                });
            }
        }
    }

    _buildUpdate(now = null, options = {}) {
        const doc = this._doc || {};
        const ctor = this.constructor;

        const atomics = this[kAtomicOps];
        const modified = this[kModifiedPaths];

        const hasModified = modified && modified.size > 0;

        let hasAtomics = false;
        if (atomics) {
            for (const op in atomics) {
                const bucket = atomics[op];
                if (!bucket) continue;
                for (const k in bucket) {
                    hasAtomics = true;
                    break;
                }
                if (hasAtomics) break;
            }
        }

        const usePartial = hasModified || hasAtomics;

        // 1) Partial update when we have tracking/atomics (fast + conflict-safe)
        if (usePartial) {
            const update = Object.create(null);

            if (hasAtomics) {
                for (const op in atomics) {
                    const bucket = atomics[op];
                    if (!bucket) continue;

                    let hasKeys = false;
                    for (const k in bucket) {
                        hasKeys = true;
                        break;
                    }
                    if (!hasKeys) continue;

                    update[op] = { ...bucket };
                }
            }

            // Merge modified paths into $set (skip conflicts like $inc/$push/$unset)
            const set = update.$set || (update.$set = Object.create(null));

            if (hasModified) {
                for (const path of modified) {
                    if (path === "_id" || (ctor.versionKey && path === ctor.versionKey)) continue;
                    if (atomics && this._hasAtomicConflict(atomics, path)) continue;
                    set[path] = getPath(doc, path);
                }
            }

            // Timestamps (update-only)
            if (now && ctor.timestamps) {
                const updatedAt = ctor.updatedAt || "updatedAt";
                set[updatedAt] = now;
            }

            // Remove empty $set
            let hasSet = false;
            for (const k in set) {
                hasSet = true;
                break;
            }
            if (!hasSet) delete update.$set;

            // Ensure update has at least one operator
            let hasAnyOp = false;
            for (const op in update) {
                const bucket = update[op];
                if (!bucket) continue;
                for (const k in bucket) {
                    hasAnyOp = true;
                    break;
                }
                if (hasAnyOp) break;
            }

            return hasAnyOp ? update : null;
        }

        // 2) Backward-compatible full $set (matches previous behavior)
        const set = Object.create(null);
        let hasAny = false;

        for (const key in doc) {
            if (key === "_id" || (ctor.versionKey && key === ctor.versionKey)) continue;
            set[key] = doc[key];
            hasAny = true;
        }

        // Timestamps (update-only)
        if (now && ctor.timestamps) {
            const updatedAt = ctor.updatedAt || "updatedAt";
            set[updatedAt] = now;
            hasAny = true;
        }

        return hasAny ? { $set: set } : null;
    }

    increment(path, amount = 1) {
        if (!path) return this;

        const bucket = this._atomic("$inc");
        bucket[path] = (bucket[path] || 0) + amount;

        // Keep in-memory state in sync (best-effort)
        const cur = this._doc[path];
        if (typeof cur === "number" && !Number.isNaN(cur)) this._doc[path] = cur + amount;
        else if (cur === undefined) this._doc[path] = amount;

        this._markModified(path);
        return this;
    }

    decrement(path, amount = 1) {
        return this.increment(path, -amount);
    }

    unset(path) {
        if (!path) return this;
        const bucket = this._atomic("$unset");
        bucket[path] = "";

        delete this._doc[path];

        this._markModified(path);
        return this;
    }

    push(path, value) {
        if (!path) return this;

        const bucket = this._atomic("$push");

        if (bucket[path] === undefined) {
            bucket[path] = Array.isArray(value) ? { $each: value } : value;
        } else {
            const cur = bucket[path];
            if (isPlainObject(cur) && Array.isArray(cur.$each)) {
                if (Array.isArray(value)) cur.$each.push(...value);
                else cur.$each.push(value);
            } else {
                const arr = [];
                if (isPlainObject(cur) && Array.isArray(cur.$each)) arr.push(...cur.$each);
                else arr.push(cur);
                if (Array.isArray(value)) arr.push(...value);
                else arr.push(value);
                bucket[path] = { $each: arr };
            }
        }

        // In-memory state
        let arr = this._doc[path];
        if (!Array.isArray(arr)) {
            arr = [];
            this._doc[path] = arr;
        }
        if (Array.isArray(value)) arr.push(...value);
        else arr.push(value);

        this._markModified(path);
        return this;
    }

    pull(path, value) {
        if (!path) return this;

        const bucket = this._atomic("$pull");
        bucket[path] = value;

        // In-memory best-effort removal (strict equality)
        const arr = this._doc[path];
        if (Array.isArray(arr)) {
            for (let i = arr.length - 1; i >= 0; i--) {
                if (arr[i] === value) arr.splice(i, 1);
            }
        }

        this._markModified(path);
        return this;
    }

    addToSet(path, value) {
        if (!path) return this;

        const bucket = this._atomic("$addToSet");

        if (bucket[path] === undefined) {
            bucket[path] = Array.isArray(value) ? { $each: value } : value;
        } else {
            const cur = bucket[path];
            if (isPlainObject(cur) && Array.isArray(cur.$each)) {
                if (Array.isArray(value)) cur.$each.push(...value);
                else cur.$each.push(value);
            } else {
                const arr = [];
                arr.push(cur);
                if (Array.isArray(value)) arr.push(...value);
                else arr.push(value);
                bucket[path] = { $each: arr };
            }
        }

        // In-memory best-effort: only add if missing (strict equality)
        let arr = this._doc[path];
        if (!Array.isArray(arr)) {
            arr = [];
            this._doc[path] = arr;
        }

        if (Array.isArray(value)) {
            for (let i = 0; i < value.length; i++) {
                if (!arr.includes(value[i])) arr.push(value[i]);
            }
        } else {
            if (!arr.includes(value)) arr.push(value);
        }

        this._markModified(path);
        return this;
    }

    /**
     * Mass-assign (mutator aware).
     * Backwards compatible addition.
     */
    fill(attributes = {}) {
        const ctor = this.constructor;
        const fillable = Array.isArray(ctor.fillable) ? ctor.fillable : null;
        const guarded = Array.isArray(ctor.guarded) ? ctor.guarded : null;

        for (const k in attributes) {
            if (fillable && !fillable.includes(k)) continue;
            if (guarded && (guarded.includes(k) || guarded.includes('*'))) continue;
            this.set(k, attributes[k]);
        }
        return this;
    }

    toProtectedDocument(options = {}) {
        return this.constructor.protectDocument(this._doc, options);
    }

    /**
     * Convert Model to JSON (for API responses).
     * Includes 'appends' fields and removes 'hidden' fields.
     */
    toJSON() {
        const ctor = this.constructor;

        const appends = ctor.appends || EMPTY_ARRAY;
        const hidden = ctor.hidden || EMPTY_ARRAY;
        const visible = ctor.visible || null;

        const virtuals =
            ctor.serializeVirtuals && ctor._virtuals && ctor._virtuals.size > 0
                ? ctor._virtuals
                : null;

        // Fast path: no transforms => just shallow clone
        if (appends.length === 0 && hidden.length === 0 && !visible && !virtuals) {
            return { ...this._doc };
        }

        let output;
        if (Array.isArray(visible) && visible.length > 0) {
            output = {};
            for (let i = 0; i < visible.length; i++) {
                const key = visible[i];
                if (this._doc && Object.prototype.hasOwnProperty.call(this._doc, key)) output[key] = this._doc[key];
            }
        } else {
            output = { ...this._doc };
        }

        if (appends.length > 0) {
            for (let i = 0; i < appends.length; i++) {
                const field = appends[i];
                output[field] = this.get(field);
            }
        }

        // Optional: include all virtuals in JSON (mongoose-like)
        if (virtuals) {
            for (const [field] of virtuals) {
                if (output[field] !== undefined) continue;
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

    only(keys = []) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const key of list) out[key] = this.get(key);
        return out;
    }

    except(keys = []) {
        const deny = new Set(Array.isArray(keys) ? keys : [keys]);
        const out = this.toJSON();
        for (const key of deny) delete out[key];
        return out;
    }

    getOriginal(path = null, fallback = undefined) {
        if (!path) return deepClone(this._original || {});
        const value = getPath(this._original || {}, path, fallback);
        return deepClone(value);
    }

    syncOriginal() {
        this._original = deepClone(this._doc || {});
        this._changes = null;
        return this;
    }

    isDirty(path = null) {
        if (path) return !deepEqual(this.get(path), getPath(this._original || {}, path));
        return !deepEqual(this._doc || {}, this._original || {});
    }

    wasChanged(path = null) {
        if (!this._changes) return false;
        if (path) return Object.prototype.hasOwnProperty.call(this._changes, path);
        return Object.keys(this._changes).length > 0;
    }

    async refresh(options = {}) {
        if (!this._doc || !this._doc._id) return this;
        const fresh = await this.constructor.findById(this._doc._id, options);
        if (fresh && fresh._doc) {
            this._doc = deepClone(fresh._doc);
            this._id = this._doc._id || null;
            this._isNew = false;
            this.syncOriginal();
        }
        return this;
    }

    replicate(overrides = {}) {
        const data = deepClone(this._doc || {});
        delete data._id;
        return new this.constructor({ ...data, ...(overrides || {}) });
    }

    // Compatibility shim (in case anything referenced the old instance helper)
    _studlyCase(str) {
        return this.constructor._studlyCase(str);
    }

    // ==========================================
    // Domain events
    // ==========================================

    recordEvent(event, payload = {}, options = {}) {
        if (!this._domainEvents) this._domainEvents = [];
        const value = typeof event === "string"
            ? { name: event, payload, aggregateType: this.constructor.name, aggregateId: this._doc?._id, ...options }
            : event;
        this._domainEvents.push(value);
        return this;
    }

    domainEvents() {
        return this._domainEvents ? this._domainEvents.slice() : [];
    }

    releaseEvents() {
        const events = this._domainEvents ? this._domainEvents.splice(0) : [];
        return events;
    }

    pullDomainEvents() {
        return this.releaseEvents();
    }

    // ==========================================
    // Relationships
    // ==========================================

    /** Resolve a named relation object without changing legacy relation helpers. */
    relation(name) {
        return createRelation(this, name);
    }

    async load(...names) {
        const paths = names.flat().filter(Boolean);
        await loadRelations(this, paths);
        return this;
    }

    async loadMissing(...names) {
        const paths = names.flat().filter((name) => !this.relationLoaded(name));
        if (paths.length) await loadRelations(this, paths);
        return this;
    }

    setRelation(name, value) {
        return assignRelation(this, name, value);
    }

    unsetRelation(name) {
        this._relations?.delete?.(String(name));
        if (this._doc) delete this._doc[name];
        return this;
    }

    relationLoaded(name) {
        return this._relations?.has?.(String(name)) === true;
    }

    hasManyRelation(RelatedModel, foreignKey = null, localKey = "_id", options = {}) {
        return new Relation(this, relations.hasMany(RelatedModel, {
            ...options,
            parentModel: this.constructor,
            foreignKey: foreignKey || `${this.constructor.name.toLowerCase()}_id`,
            localKey,
        }), options.name || null);
    }

    hasOneRelation(RelatedModel, foreignKey = null, localKey = "_id", options = {}) {
        return new Relation(this, relations.hasOne(RelatedModel, {
            ...options,
            parentModel: this.constructor,
            foreignKey: foreignKey || `${this.constructor.name.toLowerCase()}_id`,
            localKey,
        }), options.name || null);
    }

    belongsToRelation(RelatedModel, foreignKey = null, ownerKey = "_id", options = {}) {
        return new Relation(this, relations.belongsTo(RelatedModel, {
            ...options,
            foreignKey: foreignKey || `${RelatedModel.name.toLowerCase()}_id`,
            ownerKey,
        }), options.name || null);
    }

    belongsToManyRelation(RelatedModel, foreignKey = null, relatedKey = "_id", options = {}) {
        return new Relation(this, relations.belongsToMany(RelatedModel, {
            ...options,
            foreignKey: foreignKey || `${RelatedModel.name.toLowerCase()}_ids`,
            relatedKey,
        }), options.name || null);
    }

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
        return doc ? new this(doc, { exists: true }) : null;
    }

    static _hydrateMany(docs) {
        if (!docs || docs.length === 0) return [];
        const out = new Array(docs.length);
        for (let i = 0; i < docs.length; i++) out[i] = new this(docs[i], { exists: true });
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
