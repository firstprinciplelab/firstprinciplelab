
'use strict';

// src/rawmongo/orm/builder.js

import BSON from "#bson";
import { canonicalHash } from "../utils/canonical.js";
import { deepClone, getPath, setPath } from "../utils/document.js";
import { getMongoContext } from "../context.js";
import { getRelationDefinition } from "./relations.js";
import { RawMongoQueryPlanError } from "../errors.js";
import { ExtensionRegistry } from "../extensions/registry.js";
import { QueryAst, QuerySpecification } from "./query-ast.js";
import { WritePlan } from "./write-plan.js";
import { getRelationBatchRegistry, relationBatchSignature } from "./relation-batch.js";

const { ObjectId } = BSON;

const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJ = Object.freeze({});

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}


function collectPlanStages(value, output = []) {
  if (!value || typeof value !== "object") return output;
  if (typeof value.stage === "string") output.push(value.stage);
  if (typeof value.nodeType === "string") output.push(value.nodeType);
  if (Array.isArray(value)) {
    for (const entry of value) collectPlanStages(entry, output);
    return output;
  }
  for (const [key, child] of Object.entries(value)) {
    if (["rejectedPlans", "allPlansExecution"].includes(key)) continue;
    if (child && typeof child === "object") collectPlanStages(child, output);
  }
  return output;
}

function explainSummary(explain) {
  if (!explain || typeof explain !== "object") return null;
  const execution = explain.executionStats
    || explain.stages?.find?.((stage) => stage?.$cursor)?.$cursor?.executionStats
    || explain.queryPlanner?.winningPlan?.executionStats
    || null;
  const winningPlan = explain.queryPlanner?.winningPlan
    || explain.stages?.find?.((stage) => stage?.$cursor)?.$cursor?.queryPlanner?.winningPlan
    || explain.winningPlan
    || explain;
  const stages = Array.from(new Set(collectPlanStages(winningPlan)));
  const returned = Number(execution?.nReturned ?? explain.nReturned ?? 0) || 0;
  const documentsExamined = Number(execution?.totalDocsExamined ?? explain.totalDocsExamined ?? 0) || 0;
  const keysExamined = Number(execution?.totalKeysExamined ?? explain.totalKeysExamined ?? 0) || 0;
  const examined = documentsExamined + keysExamined;
  return {
    stages,
    returned,
    documentsExamined,
    keysExamined,
    examinedToReturnedRatio: returned > 0 ? examined / returned : (examined > 0 ? Infinity : 0),
    collectionScan: stages.includes("COLLSCAN"),
    indexScan: stages.some((stage) => /IXSCAN|DISTINCT_SCAN|EXPRESS_IXSCAN/.test(stage)),
    inMemorySort: stages.some((stage) => stage === "SORT" || stage === "SORT_KEY_GENERATOR"),
  };
}

function evaluatePlanBudget(summary, budget = {}) {
  const violations = [];
  if (!summary) return { passes: null, violations: ["explain data is required to evaluate the query budget"] };
  if (budget.requireIndex === true && !summary.indexScan) violations.push("query did not use an index");
  if (budget.forbidCollectionScan === true && summary.collectionScan) violations.push("query uses a collection scan");
  if (budget.forbidInMemorySort === true && summary.inMemorySort) violations.push("query uses an in-memory sort");
  if (Number.isFinite(Number(budget.maxDocumentsExamined)) && summary.documentsExamined > Number(budget.maxDocumentsExamined)) {
    violations.push(`documents examined ${summary.documentsExamined} exceeds ${budget.maxDocumentsExamined}`);
  }
  if (Number.isFinite(Number(budget.maxKeysExamined)) && summary.keysExamined > Number(budget.maxKeysExamined)) {
    violations.push(`keys examined ${summary.keysExamined} exceeds ${budget.maxKeysExamined}`);
  }
  if (Number.isFinite(Number(budget.maxExaminedRatio)) && summary.examinedToReturnedRatio > Number(budget.maxExaminedRatio)) {
    violations.push(`examined/returned ratio ${summary.examinedToReturnedRatio} exceeds ${budget.maxExaminedRatio}`);
  }
  if (Number.isFinite(Number(budget.maxReturned)) && summary.returned > Number(budget.maxReturned)) {
    violations.push(`returned documents ${summary.returned} exceeds ${budget.maxReturned}`);
  }
  return { passes: violations.length === 0, violations };
}

function parseSelectTokens(tokens, out) {
  // out: { proj, mode }
  // mode: 0 unknown, 1 include, -1 exclude
  let { proj, mode } = out;

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    if (!raw) continue;

    const t = String(raw).trim();
    if (!t) continue;

    if (t[0] === "-") {
      const key = t.slice(1);
      if (!key) continue;
      if (mode === 1) {
        throw new Error("Projection Error: cannot mix include and exclude fields.");
      }
      mode = -1;
      proj[key] = 0;
      continue;
    }

    if (mode === -1) {
      throw new Error("Projection Error: cannot mix include and exclude fields.");
    }
    mode = 1;
    proj[t] = 1;
  }

  out.mode = mode;
}

export class QueryBuilder {
  static macros = new ExtensionRegistry("queryBuilderMacros", { maxEntries: 256 });

  static registerMacro(name, callback, options = {}) {
    if (typeof callback !== "function") throw new TypeError("QueryBuilder.registerMacro(name, callback) expects a function.");
    this.macros.register(name, callback, options);
    return this;
  }

  static forgetMacro(name) { this.macros.unregister(name); return this; }
  static hasMacro(name) { return this.macros.has(name); }
  static freezeMacros() { this.macros.freeze(); return this; }

  /**
   * @param {Collection} collection
   * @param {Class|null} modelClass
   * @param {RawNodeCache|null} cache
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

    // ORM modifiers (zero overhead when unused)
    this._lean = false;
    this._populates = null;
    this._relationAggregates = null;

    // Projection mode: 0 unset, 1 include, -1 exclude
    this._projectionMode = 0;

    // Protected scopes are composed with user predicates using $and. They are
    // intentionally kept outside `_filter`, so `orWhere()` cannot bypass soft
    // delete, tenant, or application security constraints.
    this._globalScopes = new Map();
    this._disabledScopes = new Set();
    this._softDeleteField = null;
    this._tenantScopeName = null;
    this._immutableMode = false;
    this._immutableTerminals = collection?.client?.options?.profile !== "compat";
    this._queryBudget = null;

    if (modelClass && modelClass.softDeletes) {
      this._softDeleteField = modelClass.deletedAt || "deletedAt";
      this._globalScopes.set("softDeletes", { [this._softDeleteField]: null });
    }

    const declaredScopes = modelClass?.globalScopes;
    if (declaredScopes instanceof Map) {
      for (const [name, scope] of declaredScopes) this._globalScopes.set(String(name), scope);
    } else if (declaredScopes && typeof declaredScopes === "object") {
      for (const [name, scope] of Object.entries(declaredScopes)) this._globalScopes.set(name, scope);
    }

    const tenantKey = modelClass?.tenantKey || modelClass?.tenancy?.key || null;
    const tenantId = getMongoContext()?.tenantId;
    if (tenantKey && tenantId !== undefined && tenantId !== null) {
      this._tenantScopeName = "tenant";
      this._globalScopes.set(this._tenantScopeName, { [tenantKey]: tenantId });
    }
  }

  _scopeDocument(scope) {
    if (typeof scope === "function") {
      const value = scope(this, getMongoContext() || {});
      if (value && typeof value.then === "function") {
        throw new TypeError("Async query scopes cannot be evaluated during synchronous query compilation. Resolve the scope before building the query.");
      }
      return value && typeof value === "object" ? value : null;
    }
    return scope && typeof scope === "object" ? scope : null;
  }

  _effectiveFilter() {
    const clauses = [];
    for (const [name, scope] of this._globalScopes) {
      if (this._disabledScopes.has(name)) continue;
      const document = this._scopeDocument(scope);
      if (document && Object.keys(document).length) clauses.push(document);
    }
    if (this._filter && Object.keys(this._filter).length) clauses.push(this._filter);
    if (clauses.length === 0) return {};
    if (clauses.length === 1) return clauses[0];
    return { $and: clauses };
  }

  _terminalBuilder() {
    return this._immutableMode || this._immutableTerminals ? this.clone() : this;
  }

  _nestedBuilder() {
    const nested = new QueryBuilder(this.collection, this.modelClass, this.cacheEngine);
    nested._globalScopes.clear();
    nested._disabledScopes.clear();
    nested._softDeleteField = null;
    nested._tenantScopeName = null;
    return nested;
  }

  // ==========================================
  // Build helpers (used by explain/debug/clone)
  // ==========================================

  build() {
    const filter = this._effectiveFilter();
    if (!this._isAggregation) {
      return {
        kind: "find",
        filter,
        options: this._options,
      };
    }

    const options = this._options;
    const pipeline = [{ $match: filter }, ...this._pipeline];

    if (options.sort) pipeline.push({ $sort: options.sort });
    if (options.skip) pipeline.push({ $skip: options.skip });
    if (options.limit) pipeline.push({ $limit: options.limit });
    if (options.projection) pipeline.push({ $project: options.projection });

    return {
      kind: "aggregate",
      pipeline,
      options,
    };
  }

  /** Return the immutable query intent without executing it. */
  toAst(options = {}) {
    return QueryAst.fromBuilder(this, options);
  }

  fingerprint() {
    return this.toAst().fingerprint;
  }

  inspect(options = {}) {
    const ast = this.toAst(options);
    return Object.freeze({
      fingerprint: ast.fingerprint,
      ast,
      compiled: Object.freeze(ast.compile()),
      model: this.modelClass?.describe?.() || null,
      securityScopes: ast.security.map((entry) => entry.name),
      executionPolicy: ast.execution,
      cache: ast.cache,
    });
  }

  applySpecification(specification) {
    const spec = specification instanceof QuerySpecification
      ? specification
      : new QuerySpecification(specification || {});
    return spec.apply(this);
  }

  specification(name, options = {}) {
    return this.applySpecification(new QuerySpecification({ name, ...options }));
  }

  executionPolicy(policy = {}) {
    return this.budget(policy);
  }

  /** Build a tenant/scope-safe fluent mutation from the effective query filter. */
  write(options = {}) {
    if (this._isAggregation) throw new TypeError('QueryBuilder.write() is unavailable for aggregation pipelines.');
    return new WritePlan(this.collection, this._effectiveFilter(), { ...this._options, ...options });
  }

  mutate(options = {}) { return this.write(options); }

  clone() {
    const qb = new QueryBuilder(this.collection, this.modelClass, this.cacheEngine);
    qb._filter = deepClone(this._filter);
    qb._options = deepClone(this._options);
    qb._pipeline = deepClone(this._pipeline);
    qb._isAggregation = this._isAggregation;
    qb._cacheTTL = this._cacheTTL;
    qb._lean = this._lean;
    qb._projectionMode = this._projectionMode;
    qb._softDeleteField = this._softDeleteField;
    qb._tenantScopeName = this._tenantScopeName;
    qb._globalScopes = new Map(Array.from(this._globalScopes, ([name, scope]) => [name, typeof scope === "function" ? scope : deepClone(scope)]));
    qb._disabledScopes = new Set(this._disabledScopes);
    qb._populates = this._populates ? deepClone(this._populates) : null;
    qb._relationAggregates = this._relationAggregates ? deepClone(this._relationAggregates) : null;
    qb._immutableMode = this._immutableMode;
    qb._immutableTerminals = this._immutableTerminals;
    qb._queryBudget = this._queryBudget ? deepClone(this._queryBudget) : null;
    return qb;
  }

  fork() { return this.clone(); }
  snapshot() { return deepClone(this.build()); }
  immutable(enable = true) { this._immutableMode = enable !== false; return this; }
  mutable() { this._immutableMode = false; return this; }
  freeze() { Object.freeze(this._filter); Object.freeze(this._options); Object.freeze(this._pipeline); return Object.freeze(this); }

  /** Apply a client or process-level named fluent query extension. */
  macro(name, ...args) {
    const key = String(name || "").trim();
    const clientRegistry = this.collection?.client?.extensions?.queryMacros
      || this.collection?.db?.client?.extensions?.queryMacros;
    const callback = clientRegistry?.get?.(key) || this.constructor.macros.get(key);
    if (typeof callback !== "function") throw new Error(`Query macro '${key}' is not registered.`);
    const result = callback.call(this, this, ...args);
    return result === undefined ? this : result;
  }

  useMacro(name, ...args) { return this.macro(name, ...args); }

  /** Apply a model-local scope, falling back to a registered query macro. */
  scope(name, ...args) {
    const callback = this.modelClass?.resolveScope?.(name);
    if (typeof callback === "function") {
      const result = callback.call(this.modelClass, this, ...args);
      return result === undefined ? this : result;
    }
    return this.macro(name, ...args);
  }

  withGlobalScope(name, scope) {
    if (!name) throw new TypeError("withGlobalScope(name, scope) requires a name.");
    this._globalScopes.set(String(name), scope);
    this._disabledScopes.delete(String(name));
    return this;
  }

  withoutGlobalScope(name) { this._disabledScopes.add(String(name)); return this; }
  withoutGlobalScopes(names = null) {
    if (names == null) for (const name of this._globalScopes.keys()) this._disabledScopes.add(name);
    else for (const name of (Array.isArray(names) ? names : [names])) this._disabledScopes.add(String(name));
    return this;
  }

  tenant(id, key = this.modelClass?.tenantKey || this.modelClass?.tenancy?.key || "tenant_id") {
    this._tenantScopeName = "tenant";
    this._globalScopes.set(this._tenantScopeName, { [key]: id });
    this._disabledScopes.delete(this._tenantScopeName);
    return this;
  }

  withoutTenantScope(capability = null) {
    const strict = this.collection?.client?.options?.profile === "strict";
    if (strict && capability !== QueryBuilder.TENANT_BYPASS) {
      throw new Error("A tenant bypass capability is required in strict mode.");
    }
    if (this._tenantScopeName) this._disabledScopes.add(this._tenantScopeName);
    return this;
  }

  // ==========================================
  // Native Modifiers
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

  allowDiskUse(flag = true) {
    this._options.allowDiskUse = !!flag;
    return this;
  }


  budget(policy = {}) {
    this._queryBudget = { ...(this._queryBudget || {}), ...(policy || {}) };
    return this;
  }

  requireIndex(enable = true) {
    return this.budget({ requireIndex: enable !== false, forbidCollectionScan: enable !== false });
  }

  maxDocumentsExamined(value) { return this.budget({ maxDocumentsExamined: Number(value) }); }
  maxKeysExamined(value) { return this.budget({ maxKeysExamined: Number(value) }); }
  maxExaminedRatio(value) { return this.budget({ maxExaminedRatio: Number(value) }); }
  forbidInMemorySort(enable = true) { return this.budget({ forbidInMemorySort: enable !== false }); }

  // ==========================================
  // ORM Modifiers
  // ==========================================

  cache(seconds) {
    this._cacheTTL = seconds | 0;
    return this;
  }

  lean(enable = true) {
    this._lean = !!enable;
    return this;
  }

  /**
   * Include soft-deleted docs in results (Model.softDeletes = true).
   */
  withTrashed() {
    if (this._softDeleteField) this._disabledScopes.add("softDeletes");
    return this;
  }

  /**
   * Only soft-deleted docs in results (Model.softDeletes = true).
   */
  onlyTrashed() {
    const field = this._softDeleteField;
    if (field) {
      this._globalScopes.set("softDeletes", { [field]: { $ne: null, $exists: true } });
      this._disabledScopes.delete("softDeletes");
    }
    return this;
  }

  /**
   * Mongoose-like populate.
   * Supports:
   *   .populate('author')
   *   .populate('author', 'name email')
   *   .populate({ path:'author', model:User, localField:'author', foreignField:'_id', as:'author', justOne:true, select:'name' })
   *   .populate([{...}, {...}])
   */
  populate(path, select = null, options = null) {
    if (!path) return this;

    if (!this._populates) this._populates = [];

    // Array form
    if (Array.isArray(path)) {
      for (let i = 0; i < path.length; i++) this.populate(path[i], select, options);
      return this;
    }

    // Object form
    if (isPlainObject(path)) {
      const cfg = { ...path };
      if (select != null && cfg.select == null) cfg.select = select;
      this._populates.push(cfg);
      return this;
    }

    // String form
    const cfg = isPlainObject(options) ? { ...options } : {};
    cfg.path = String(path);
    if (select != null) cfg.select = select;
    this._populates.push(cfg);
    return this;
  }


  /** Laravel-style eager-loading alias. */
  with(path, select = null, options = null) {
    return this.populate(path, select, options);
  }

  withCount(path, as = null, options = {}) {
    if (!this._relationAggregates) this._relationAggregates = [];
    this._relationAggregates.push({ type: "count", path: String(path), as: as || `${String(path).replace(/\./g, "_")}_count`, options });
    this.populate(path, null, options);
    return this;
  }

  withExists(path, as = null, options = {}) {
    if (!this._relationAggregates) this._relationAggregates = [];
    this._relationAggregates.push({ type: "exists", path: String(path), as: as || `${String(path).replace(/\./g, "_")}_exists`, options });
    this.populate(path, null, options);
    return this;
  }

  // ==========================================
  // Debugging / explain
  // ==========================================

  async explain(verbosity = "queryPlanner") {
    if (!this.collection) throw new Error("QueryBuilder: Collection not set.");

    const built = this.build();

    if (built.kind === "aggregate") {
      return this.collection.aggregate(built.pipeline, built.options).explain(verbosity);
    }
    return this.collection.find(built.filter, built.options).explain(verbosity);
  }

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

  // ==========================================
  // Retrieving Results (Cache Aware)
  // ==========================================

  async get() {
    const built = this.build();

    const performQuery = async () => {
      if (built.kind === "aggregate") {
        return this.collection.aggregate(built.pipeline, built.options).toArray();
      }
      return this.collection.find(built.filter, built.options).toArray();
    };

    let rawResults;

    if (this._cacheTTL > 0 && this.cacheEngine) {
      const key = this._generateCacheKey(built);
      rawResults = await this.cacheEngine.getOrFetch(key, performQuery, this._cacheTTL, {
        tags: this._cacheTags(),
        staleSeconds: this._options.cacheStaleSeconds,
      });
      // Hydration and populate may mutate documents. Never mutate a shared cache
      // value or hand the same mutable graph to multiple callers.
      rawResults = deepClone(rawResults);
    } else {
      rawResults = await performQuery();
    }

    // Hydrate (unless lean)
    let results = rawResults;

    if (!this._lean && this.modelClass && Array.isArray(rawResults)) {
      const MC = this.modelClass;
      if (typeof MC._hydrateMany === "function") results = MC._hydrateMany(rawResults);
      else {
        const out = new Array(rawResults.length);
        for (let i = 0; i < rawResults.length; i++) out[i] = new MC(rawResults[i], { exists: true });
        results = out;
      }
    }

    // Populate (opt-in)
    if (this._populates && this._populates.length && results && results.length) {
      await this._applyPopulate(results);
    }
    if (this._relationAggregates && results && results.length) {
      this._applyRelationAggregates(results);
    }

    return results;
  }

  // Mongoose-like alias
  exec() {
    return this.get();
  }

  async first() {
    const query = this._terminalBuilder();
    query.limit(1);
    const results = await query.get();
    return results[0] || null;
  }

  async firstOrFail() {
    const doc = await this.first();
    if (!doc) throw new Error("DocumentNotFound");
    return doc;
  }


  /** Require exactly one result. */
  async sole() {
    const query = this._terminalBuilder();
    query.limit(2);
    const documents = await query.get();
    if (documents.length === 1) return documents[0];
    throw new RawMongoQueryPlanError(
      documents.length === 0 ? 'QueryBuilder.sole() found no documents.' : 'QueryBuilder.sole() found more than one document.',
      {
        code: documents.length === 0 ? 'RAWMONGO_SOLE_NOT_FOUND' : 'RAWMONGO_SOLE_MULTIPLE',
        details: { fingerprint: query.fingerprint(), count: documents.length },
      },
    );
  }

  /** Materialize a bounded result set with explicit document and byte ceilings. */
  async collect(options = {}) {
    const maxDocuments = Math.max(1, Number(options.maxDocuments || options.limit || 10_000));
    const maxBytes = Math.max(1, Number(options.maxBytes || 64 * 1024 * 1024));
    const query = this._terminalBuilder();
    const existingLimit = Number(query._options.limit || 0);
    query.limit(existingLimit > 0 ? Math.min(existingLimit, maxDocuments + 1) : maxDocuments + 1);
    const documents = await query.get();
    if (documents.length > maxDocuments) {
      throw new RawMongoQueryPlanError(`QueryBuilder.collect() exceeded ${maxDocuments} documents.`, {
        code: 'RAWMONGO_COLLECTION_DOCUMENT_LIMIT',
        details: { maxDocuments, fingerprint: query.fingerprint() },
      });
    }
    let bytes = 0;
    for (const document of documents) {
      const value = typeof document?.toJSON === 'function' ? document.toJSON() : document;
      try { bytes += Buffer.byteLength(JSON.stringify(value)); }
      catch { bytes += maxBytes + 1; }
      if (bytes > maxBytes) {
        throw new RawMongoQueryPlanError(`QueryBuilder.collect() exceeded ${maxBytes} bytes.`, {
          code: 'RAWMONGO_COLLECTION_BYTE_LIMIT',
          details: { maxBytes, bytes, documents: documents.length, fingerprint: query.fingerprint() },
        });
      }
    }
    return Object.freeze({ documents: Object.freeze(documents), count: documents.length, bytes, fingerprint: query.fingerprint() });
  }

  async find(id) {
    const _id = typeof id === "string" && ObjectId.isValid(id) ? new ObjectId(id) : id;
    return this._terminalBuilder().where("_id", _id).first();
  }

  // Alias
  findById(id) {
    return this.find(id);
  }

  async value(column) {
    const doc = await this._terminalBuilder().select(column).first();
    if (!doc) return null;
    return typeof doc.get === "function" ? doc.get(column) : doc[column];
  }

  async pluck(column, key = null) {
    const query = this._terminalBuilder().select(key ? [column, key] : column);
    const docs = await query.get();
    if (!docs || docs.length === 0) return key ? Object.freeze({}) : EMPTY_ARRAY;

    const read = (doc, path) => typeof doc?.get === "function" ? doc.get(path) : path.split('.').reduce((value, part) => value?.[part], doc);
    if (key) {
      const output = Object.create(null);
      for (const doc of docs) output[String(read(doc, key))] = read(doc, column);
      return Object.freeze(output);
    }
    const out = new Array(docs.length);
    for (let i = 0; i < docs.length; i++) out[i] = read(docs[i], column);
    return out;
  }

  async count() {
    return this.collection.countDocuments(this._effectiveFilter(), this._options);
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

  project(spec) {
    this._options.projection = spec;
    // infer projection mode
    this._projectionMode = 0;
    for (const k in spec || EMPTY_OBJ) {
      const v = spec[k];
      if (v === 0) this._projectionMode = -1;
      else if (v === 1) this._projectionMode = 1;
      break;
    }
    return this;
  }

  /**
   * Supports:
   *  .select('name email')
   *  .select('-password -token')
   *  .select(['name','email'])
   *  .select('name', 'email')
   */
  select(...columns) {
    if (!this._options.projection) this._options.projection = {};
    const proj = this._options.projection;

    const ctx = { proj, mode: this._projectionMode };

    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];

      if (!col) continue;

      if (Array.isArray(col)) {
        parseSelectTokens(col, ctx);
        continue;
      }

      if (typeof col === "string") {
        // split on whitespace
        parseSelectTokens(col.split(/\s+/), ctx);
        continue;
      }

      if (isPlainObject(col)) {
        // direct projection object
        // WARNING: mixing include/exclude still applies
        for (const k in col) {
          const v = col[k];
          if (v === 0) {
            if (ctx.mode === 1) throw new Error("Projection Error: cannot mix include and exclude fields.");
            ctx.mode = -1;
          } else if (v === 1) {
            if (ctx.mode === -1) throw new Error("Projection Error: cannot mix include and exclude fields.");
            ctx.mode = 1;
          }
          proj[k] = v;
        }
        continue;
      }
    }

    this._projectionMode = ctx.mode;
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

  _queryCaster(column) {
    const MC = this.modelClass;
    if (!MC || typeof MC._queryCaster !== "function") return null;
    return MC._queryCaster(column);
  }

  _castQueryValue(column, value) {
    // Fast special-case for _id
    if (column === "_id") {
      if (typeof value === "string" && value.length === 24 && ObjectId.isValid(value)) {
        return new ObjectId(value);
      }
      return value;
    }

    const caster = this._queryCaster(column);
    return caster ? caster(value) : value;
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
    if (argc === 2) {
      value = operator;
      operator = "=";
    }

    // Cast (schema-aware)
    value = this._castQueryValue(column, value);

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

  whereGroup(callback) {
    if (typeof callback !== "function") throw new TypeError("whereGroup(callback) requires a function.");
    const nested = this._nestedBuilder();
    callback(nested);
    const condition = nested._filter;
    if (Object.keys(condition).length) {
      if (!Array.isArray(this._filter.$and)) this._filter.$and = [];
      this._filter.$and.push(condition);
    }
    return this;
  }

  orWhereGroup(callback) {
    if (typeof callback !== "function") throw new TypeError("orWhereGroup(callback) requires a function.");
    const nested = this._nestedBuilder();
    callback(nested);
    if (Object.keys(nested._filter).length) return this.orWhere(nested._filter);
    return this;
  }

  whereNot(callback) {
    if (typeof callback !== "function") throw new TypeError("whereNot(callback) requires a function.");
    const nested = this._nestedBuilder();
    callback(nested);
    if (Object.keys(nested._filter).length) {
      if (!Array.isArray(this._filter.$nor)) this._filter.$nor = [];
      this._filter.$nor.push(nested._filter);
    }
    return this;
  }

  whereAny(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    const clauses = fields.map((column) => { const condition = {}; this._whereInto(condition, column, operator, value, 3); return condition; });
    if (!Array.isArray(this._filter.$and)) this._filter.$and = [];
    this._filter.$and.push({ $or: clauses });
    return this;
  }

  whereAll(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    for (const column of fields) this.where(column, operator, value);
    return this;
  }

  whereNone(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    const clauses = fields.map((column) => { const condition = {}; this._whereInto(condition, column, operator, value, 3); return condition; });
    if (!Array.isArray(this._filter.$nor)) this._filter.$nor = [];
    this._filter.$nor.push(...clauses);
    return this;
  }

  whereIn(column, values) {
    if (!Array.isArray(values)) values = [values];

    if (column === "_id") {
      // Only allocate if we actually need to cast something.
      let needsCast = false;
      for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (typeof v === "string" && v.length === 24 && ObjectId.isValid(v)) {
          needsCast = true;
          break;
        }
      }
      if (needsCast) {
        const out = new Array(values.length);
        for (let i = 0; i < values.length; i++) {
          const v = values[i];
          out[i] =
            typeof v === "string" && v.length === 24 && ObjectId.isValid(v) ? new ObjectId(v) : v;
        }
        values = out;
      }
    } else {
      const caster = this._queryCaster(column);
      if (caster) {
        const out = new Array(values.length);
        for (let i = 0; i < values.length; i++) out[i] = caster(values[i]);
        values = out;
      }
    }

    this._filter[column] = { $in: values };
    return this;
  }

  whereNotIn(column, values) {
    if (!Array.isArray(values)) values = [values];

    if (column === "_id") {
      let needsCast = false;
      for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (typeof v === "string" && v.length === 24 && ObjectId.isValid(v)) {
          needsCast = true;
          break;
        }
      }
      if (needsCast) {
        const out = new Array(values.length);
        for (let i = 0; i < values.length; i++) {
          const v = values[i];
          out[i] =
            typeof v === "string" && v.length === 24 && ObjectId.isValid(v) ? new ObjectId(v) : v;
        }
        values = out;
      }
    } else {
      const caster = this._queryCaster(column);
      if (caster) {
        const out = new Array(values.length);
        for (let i = 0; i < values.length; i++) out[i] = caster(values[i]);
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

  inRandomOrder(size = null) {
    this._isAggregation = true;
    const n = size || this._options.limit || 100;
    this._pipeline.push({ $sample: { size: n } });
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
    // Schema-aware timestamps (opt-in)
    const MC = this.modelClass;
    const update = { $set: { ...data } };

    if (MC && MC.timestamps) {
      const updatedAt = MC.updatedAt || "updatedAt";
      update.$set[updatedAt] = new Date();
    }

    return this.collection.updateMany(this._effectiveFilter(), update);
  }

  async delete() {
    // Soft deletes (opt-in)
    const MC = this.modelClass;
    const field = this._softDeleteField;

    if (MC && field) {
      const set = { [field]: new Date() };
      if (MC.timestamps) {
        const updatedAt = MC.updatedAt || "updatedAt";
        set[updatedAt] = new Date();
      }
      return this.collection.updateMany(this._effectiveFilter(), { $set: set });
    }

    return this.collection.deleteMany(this._effectiveFilter());
  }

  async forceDelete() {
    return this.collection.deleteMany(this._effectiveFilter());
  }

  async restore() {
    const MC = this.modelClass;
    const field = this._softDeleteField;
    if (!MC || !field) return this.collection.updateMany(this._effectiveFilter(), { $set: {} });

    const set = { [field]: null };
    if (MC.timestamps) {
      const updatedAt = MC.updatedAt || "updatedAt";
      set[updatedAt] = new Date();
    }
    return this.collection.updateMany(this._effectiveFilter(), { $set: set });
  }

  async increment(column, amount = 1) {
    const update = { $inc: { [column]: amount } };
    const MC = this.modelClass;
    if (MC && MC.timestamps) {
      const updatedAt = MC.updatedAt || "updatedAt";
      update.$set = { [updatedAt]: new Date() };
    }
    return this.collection.updateMany(this._effectiveFilter(), update);
  }

  async decrement(column, amount = 1) {
    return this.increment(column, -amount);
  }

  // ==========================================
  // Advanced Retrieval (Pagination & Chunking)
  // ==========================================

  async paginate(perPage = 15, page = 1) {
    const skip = (page - 1) * perPage;

    // Aggregation pagination (accurate totals)
    if (this._isAggregation) {
      const options = this._options;

      // Base pipeline WITHOUT pagination stages
      const base = [{ $match: this._effectiveFilter() }, ...this._pipeline];
      if (options.sort) base.push({ $sort: options.sort });

      // Count AFTER base pipeline
      const countPipe = base.concat([{ $count: "count" }]);
      const countArr = await this.collection.aggregate(countPipe, options).toArray();
      const total = (countArr[0] && countArr[0].count) || 0;

      // Page data
      const pagePipe = base.slice();
      pagePipe.push({ $skip: skip }, { $limit: perPage });
      if (options.projection) pagePipe.push({ $project: options.projection });

      let rows = await this.collection.aggregate(pagePipe, options).toArray();

      let data = rows;

      if (!this._lean && this.modelClass) {
        const MC = this.modelClass;
        if (typeof MC._hydrateMany === "function") data = MC._hydrateMany(rows);
        else data = rows.map((d) => new MC(d, { exists: true }));
      }

      if (this._populates && this._populates.length && data && data.length) {
        await this._applyPopulate(data);
      }

      return {
        data,
        meta: {
          total,
          per_page: perPage,
          current_page: page,
          last_page: Math.ceil(total / perPage),
          from: total === 0 ? 0 : skip + 1,
          to: skip + data.length,
        },
      };
    }

    // Find pagination
    const filter = this._effectiveFilter();
    const options = this._options;

    const total = await this.collection.countDocuments(filter);
    const pageOptions = { ...options, skip, limit: perPage };

    let rows = await this.collection.find(filter, pageOptions).toArray();

    let data = rows;

    if (!this._lean && this.modelClass) {
      const MC = this.modelClass;
      if (typeof MC._hydrateMany === "function") data = MC._hydrateMany(rows);
      else data = rows.map((d) => new MC(d, { exists: true }));
    }

    if (this._populates && this._populates.length && data && data.length) {
      await this._applyPopulate(data);
    }

    return {
      data,
      meta: {
        total,
        per_page: perPage,
        current_page: page,
        last_page: Math.ceil(total / perPage),
        from: total === 0 ? 0 : skip + 1,
        to: skip + data.length,
      },
    };
  }

  async chunk(count, callback) {
    const built = this.build();
    const cursor =
      built.kind === "aggregate"
        ? this.collection.aggregate(built.pipeline, built.options)
        : this.collection.find(built.filter, built.options);

    let batch = [];

    for await (const doc of cursor) {
      batch.push(this._lean || !this.modelClass ? doc : new this.modelClass(doc, { exists: true }));

      if (batch.length === count) {
        const result = await callback(batch);
        if (result === false) {
          await cursor.close?.();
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
    const built = this.build();
    const cursor =
      built.kind === "aggregate"
        ? this.collection.aggregate(built.pipeline, built.options)
        : this.collection.find(built.filter, built.options);

    for await (const doc of cursor) {
      yield this._lean || !this.modelClass ? doc : new this.modelClass(doc, { exists: true });
    }
  }

  async chunkById(count, callback) {
    let lastId = null;
    this.orderBy("_id", "asc");
    this.limit(count);

    while (true) {
      if (lastId) this.where("_id", ">", lastId);

      const results = await this.get();
      if (results.length === 0) break;

      const shouldContinue = await callback(results);
      if (shouldContinue === false) break;

      const last = results[results.length - 1];
      // last can be Model or plain doc
      lastId = last?._id || last?._doc?._id;

      if (results.length < count) break;
    }
  }

  // ==========================================
  // Enterprise fluent DX additions
  // ==========================================

  when(condition, callback, fallback = null) {
    if (condition) {
      if (typeof callback === "function") callback(this, condition);
      return this;
    }
    if (typeof fallback === "function") fallback(this, condition);
    return this;
  }

  unless(condition, callback, fallback = null) {
    return this.when(!condition, callback, fallback);
  }

  tap(callback) {
    if (typeof callback === "function") callback(this);
    return this;
  }

  whereExists(column) {
    this._filter[column] = { $exists: true };
    return this;
  }

  whereNotExists(column) {
    this._filter[column] = { $exists: false };
    return this;
  }

  whereLike(column, pattern, options = "i") {
    const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
    this._filter[column] = { $regex: new RegExp(`^${escaped}$`, options) };
    return this;
  }

  orderByDesc(column) {
    return this.orderBy(column, "desc");
  }

  orderByAsc(column) {
    return this.orderBy(column, "asc");
  }

  withoutCache() {
    this._cacheTTL = 0;
    return this;
  }

  async findOrFail(id) {
    const doc = await this.find(id);
    if (!doc) throw new Error("DocumentNotFound");
    return doc;
  }

  async firstOrCreate(where = {}, values = {}, options = {}) {
    const found = await this.clone().where(where).first();
    if (found) return found;
    const MC = this.modelClass;
    if (MC && typeof MC.create === "function") return MC.create({ ...where, ...values }, options);
    const res = await this.collection.insertOne({ ...where, ...values }, options);
    return { ...where, ...values, _id: res.insertedId };
  }

  async updateOrCreate(where = {}, values = {}, options = {}) {
    const found = await this.clone().where(where).first();
    if (found && typeof found.fill === "function") {
      found.fill(values);
      await found.save(options);
      return found;
    }
    if (found) {
      await this.collection.updateOne(where, { $set: values }, options);
      return { ...found, ...values };
    }
    const MC = this.modelClass;
    if (MC && typeof MC.create === "function") return MC.create({ ...where, ...values }, options);
    const res = await this.collection.insertOne({ ...where, ...values }, options);
    return { ...where, ...values, _id: res.insertedId };
  }

  // async firstOrCreateAtomic(where = {}, values = {}, options = {}) {
  //   const query = this.clone().where(where);
  //   const document = await this.collection.findOneAndUpdate(
  //     query._effectiveFilter(),
  //     { $setOnInsert: { ...where, ...values } },
  //     { ...options, upsert: true, returnDocument: "after" },
  //   );
  //   if (document && this.modelClass && !this._lean) return new this.modelClass(document, { exists: true });
  //   return document;
  // }


    async firstOrCreateAtomic(
    where = {},
    values = {},
    options = {},
  ) {
    const query =
      this.clone()
        .where(where);

    const ModelClass =
      this.modelClass;

    const insert = {
      ...where,
      ...values,
    };

    if (
      ModelClass?.timestamps ===
      true
    ) {
      const now =
        new Date();

      const createdAt =
        ModelClass.createdAt ||
        'createdAt';

      const updatedAt =
        ModelClass.updatedAt ||
        'updatedAt';

      if (
        insert[createdAt] ===
        undefined
      ) {
        insert[createdAt] =
          now;
      }

      if (
        insert[updatedAt] ===
        undefined
      ) {
        insert[updatedAt] =
          now;
      }
    }

    const versionKey =
      ModelClass?.versionKey ||
      null;

    if (
      versionKey &&
      insert[versionKey] ===
        undefined
    ) {
      insert[versionKey] =
        0;
    }

    const document =
      await this.collection
        .findOneAndUpdate(
          query._effectiveFilter(),
          {
            $setOnInsert:
              insert,
          },
          {
            ...options,
            upsert:
              true,
            returnDocument:
              'after',
          },
        );

    if (
      document &&
      ModelClass &&
      !this._lean
    ) {
      return new ModelClass(
        document,
        {
          exists:
            true,
        },
      );
    }

    return document;
  }

  async updateOrCreateAtomic(
    where = {},
    values = {},
    options = {},
  ) {
    const query =
      this.clone()
        .where(where);

    const ModelClass =
      this.modelClass;

    const set = {
      ...values,
    };

    const setOnInsert = {
      ...where,
    };

    /*
     * Prevent conflicting update paths when callers repeat identity fields in
     * both where and values.
     */
    for (
      const key
      of Object.keys(set)
    ) {
      delete setOnInsert[key];
    }

    if (
      ModelClass?.timestamps ===
      true
    ) {
      const now =
        new Date();

      const createdAt =
        ModelClass.createdAt ||
        'createdAt';

      const updatedAt =
        ModelClass.updatedAt ||
        'updatedAt';

      if (
        set[updatedAt] ===
        undefined
      ) {
        set[updatedAt] =
          now;
      }

      if (
        set[createdAt] ===
          undefined &&
        setOnInsert[createdAt] ===
          undefined
      ) {
        setOnInsert[createdAt] =
          now;
      }
    }

    const versionKey =
      ModelClass?.versionKey ||
      null;

    if (
      versionKey &&
      set[versionKey] ===
        undefined &&
      setOnInsert[versionKey] ===
        undefined
    ) {
      setOnInsert[versionKey] =
        0;
    }

    const document =
      await this.collection
        .findOneAndUpdate(
          query._effectiveFilter(),
          {
            $set:
              set,

            $setOnInsert:
              setOnInsert,
          },
          {
            ...options,
            upsert:
              true,
            returnDocument:
              'after',
          },
        );

    if (
      document &&
      ModelClass &&
      !this._lean
    ) {
      return new ModelClass(
        document,
        {
          exists:
            true,
        },
      );
    }

    return document;
  }

  async updateOrCreateAtomic(where = {}, values = {}, options = {}) {
    const query = this.clone().where(where);
    const document = await this.collection.findOneAndUpdate(
      query._effectiveFilter(),
      { $set: { ...values }, $setOnInsert: { ...where } },
      { ...options, upsert: true, returnDocument: "after" },
    );
    if (document && this.modelClass && !this._lean) return new this.modelClass(document, { exists: true });
    return document;
  }

  async createOrFirst(where = {}, values = {}, options = {}) {
    try {
      const MC = this.modelClass;
      if (MC && typeof MC.create === "function") return await MC.create({ ...where, ...values }, options);
      const inserted = await this.collection.insertOne({ ...where, ...values }, options);
      return { ...where, ...values, _id: inserted.insertedId };
    } catch (error) {
      if (!/duplicate key|E11000/i.test(String(error?.message || "")) && Number(error?.mongoCode ?? error?.code) !== 11000) throw error;
      return this.clone().where(where).first();
    }
  }

  async upsertMany(rows = [], keys = ["_id"], updateFields = null, options = {}) {
    if (!Array.isArray(rows) || rows.length === 0) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    const keyList = Array.isArray(keys) ? keys : [keys];
    const ops = rows.map((row) => {
      const filter = {};
      for (const key of keyList) filter[key] = row[key];
      const set = {};
      const fields = updateFields ? (Array.isArray(updateFields) ? updateFields : [updateFields]) : Object.keys(row);
      for (const field of fields) if (!keyList.includes(field)) set[field] = row[field];
      return { updateOne: { filter, update: { $set: set }, upsert: true } };
    });
    return this.collection.bulkWrite(ops, { ordered: false, ...options });
  }

  async cursorPaginate(perPage = 15, cursor = null, options = {}) {
    const field = options.field || "_id";
    const direction = options.direction === "desc" ? "desc" : "asc";
    const q = this.clone().orderBy(field, direction).limit(perPage + 1);
    if (cursor) q.where(field, direction === "desc" ? "<" : ">", cursor);
    const rows = await q.get();
    const hasMore = rows.length > perPage;
    const data = hasMore ? rows.slice(0, perPage) : rows;
    const last = data[data.length - 1];
    const base = last && last._doc ? last._doc : last;
    return {
      data,
      meta: {
        per_page: perPage,
        next_cursor: hasMore && base ? base[field] : null,
        has_more: hasMore,
        cursor: cursor || null,
      },
    };
  }

  cursor() {
    const built = this.build();
    return built.kind === "aggregate"
      ? this.collection.aggregate(built.pipeline, built.options)
      : this.collection.find(built.filter, built.options);
  }

  stream() {
    const cursor = this.cursor();
    if (cursor && typeof cursor.stream === "function") return cursor.stream();
    return cursor;
  }

  async toArraySafe(options = {}) {
    const max = Number(options.max ?? options.limit ?? 10000) || 10000;
    const out = [];
    for await (const doc of this.lazy()) {
      out.push(doc);
      if (out.length > max) {
        throw new Error(`QueryBuilder.toArraySafe exceeded max ${max} documents. Use cursor(), lazy(), chunk(), or raise the limit.`);
      }
    }
    return out;
  }

  async each(callback) {
    if (typeof callback !== "function") throw new TypeError("QueryBuilder.each(callback) requires a function.");
    let index = 0;
    for await (const doc of this.lazy()) {
      const result = await callback(doc, index++);
      if (result === false) break;
    }
    return index;
  }

  async advise(options = {}) {
    const built = this.build();
    const filter = built.kind === "find" ? built.filter : this._effectiveFilter();
    const sort = this._options.sort || {};
    const suggested = {};
    for (const key of Object.keys(filter || {})) {
      if (key[0] !== "$") suggested[key] = 1;
    }
    for (const [key, value] of Object.entries(sort)) suggested[key] = value;

    let explain = null;
    let explainError = null;
    if (options.explain === true || options.executionStats === true) {
      try { explain = await this.explain(options.verbosity || "executionStats"); }
      catch (error) {
        explainError = error;
        if (options.failOnExplainError === true) throw error;
      }
    }
    const summary = explainSummary(explain);
    const budget = { ...(this._queryBudget || {}), ...(options.budget || {}) };
    const evaluation = Object.keys(budget).length ? evaluatePlanBudget(summary, budget) : { passes: true, violations: [] };
    const warnings = [];
    if (summary?.collectionScan) warnings.push("collection scan detected");
    if (summary?.inMemorySort) warnings.push("in-memory sort detected");
    if (summary?.examinedToReturnedRatio > 100) warnings.push("high examined-to-returned ratio");
    if (explainError) warnings.push(`explain failed: ${explainError.message || explainError}`);

    return {
      collection: this.collection.collectionName,
      kind: built.kind,
      fingerprint: canonicalHash({ collection: this.collection.collectionName, ...built }),
      filterKeys: Object.keys(filter || {}).filter((key) => key[0] !== "$"),
      sortKeys: Object.keys(sort),
      suggestedIndexes: Object.keys(suggested).length ? [suggested] : [],
      reason: Object.keys(suggested).length ? "filter/sort shape can benefit from a matching index" : "no filter/sort index recommendation",
      explain,
      summary,
      budget,
      passesBudget: evaluation.passes,
      violations: evaluation.violations,
      warnings,
    };
  }

  async assertPlan(options = {}) {
    const report = await this.advise({ ...options, explain: options.explain !== false });
    if (report.passesBudget === false || (report.passesBudget === null && options.allowUnknown !== true)) {
      throw new RawMongoQueryPlanError(`Query plan policy failed for ${this.collection.collectionName}.`, {
        collectionName: this.collection.collectionName,
        details: report,
      });
    }
    return report;
  }

  // ==========================================
  // Passthrough (driver parity)
  // ==========================================

  async findOneAndUpdate(arg1, arg2, arg3) {
    let result;

    if (arg3 !== undefined) {
      result = await this.collection.findOneAndUpdate(arg1, arg2, arg3);
    } else if (arg2 !== undefined) {
      const isOptions = arg2.returnDocument || arg2.upsert || arg2.sort || arg2.projection;
      if (isOptions) {
        result = await this.collection.findOneAndUpdate(this._effectiveFilter(), arg1, arg2);
      } else {
        result = await this.collection.findOneAndUpdate(arg1, arg2, {});
      }
    } else {
      result = await this.collection.findOneAndUpdate(this._effectiveFilter(), arg1, {});
    }

    if (result && this.modelClass && !this._lean) {
      return new this.modelClass(result, { exists: true });
    }
    return result;
  }

  async findOneAndDelete(arg1, arg2) {
    let result;

    if (arg2 !== undefined) {
      result = await this.collection.findOneAndDelete(arg1, arg2);
    } else if (arg1 && (arg1.sort || arg1.projection || arg1.maxTimeMS)) {
      result = await this.collection.findOneAndDelete(this._effectiveFilter(), arg1);
    } else if (Object.keys(this._effectiveFilter()).length > 0) {
      result = await this.collection.findOneAndDelete(this._effectiveFilter(), arg1 || {});
    } else {
      result = await this.collection.findOneAndDelete(arg1 || {}, {});
    }

    if (result && this.modelClass && !this._lean) {
      return new this.modelClass(result, { exists: true });
    }
    return result;
  }

  // ==========================================
  // Populate internals
  // ==========================================

  async _applyPopulate(docs) {
    const populates = this._populates;
    if (!populates || populates.length === 0) return;

    for (let i = 0; i < populates.length; i++) {
      await this._populateOne(docs, populates[i]);
    }
  }

  _normalizePopulateConfig(cfg) {
    const out = { ...cfg };

    const path = out.path;
    if (!path) return null;

    const MC = this.modelClass;

    // Prefer an explicitly declared relationship. This remains additive to
    // schema-ref inference and legacy populate configuration.
    if (MC) {
      const definition = getRelationDefinition(MC, path);
      if (definition) Object.assign(out, definition.toPopulateConfig(path), cfg);
    }

    // Infer from schema if possible
    if (MC && !out.model && typeof MC._schemaRule === "function") {
      const rule = MC._schemaRule(path);
      if (rule) {
        // ref can be class or string
        if (rule.ref) out.model = rule.ref;
        // array of refs: { type:Array, of:{ type:ObjectId, ref:User } }
        if (!out.model && rule.type === Array && rule.of && rule.of.ref) out.model = rule.of.ref;

        if (out.justOne === undefined) {
          if (rule.type === Array) out.justOne = false;
          else out.justOne = true;
        }

        if (!out.localField) out.localField = path;
        if (!out.foreignField) out.foreignField = "_id";
        if (!out.as) out.as = path;
      }
    }

    if (!out.localField) out.localField = path;
    if (!out.foreignField) out.foreignField = "_id";
    if (!out.as) out.as = path;

    // Resolve string model names via registry
    if (MC && typeof out.model === "string" && typeof MC.resolve === "function") {
      out.model = MC.resolve(out.model);
    }

    // If model is still a string and resolve wasn't available, we can't populate
    if (!out.model || typeof out.model !== "function") return null;

    // Default justOne: if localField holds an array, user should explicitly set; assume true by default
    if (out.justOne === undefined) out.justOne = true;

    return out;
  }

  async _populateOne(docs, cfg) {
    const config = this._normalizePopulateConfig(cfg);
    if (!config) return;

    const RelatedModel = config.model;
    const localField = config.localField;
    const foreignField = config.foreignField;
    const as = config.as;
    const justOne = !!config.justOne;

    // Collect ids
    const ids = [];
    for (let i = 0; i < docs.length; i++) {
      const doc = docs[i];
      const base = doc && doc._doc ? doc._doc : doc;
      if (!base) continue;

      const v = getPath(base, localField);
      if (v === undefined || v === null) continue;

      if (Array.isArray(v)) {
        for (let j = 0; j < v.length; j++) {
          const id = v[j];
          if (id === undefined || id === null) continue;
          ids.push(id);
        }
      } else {
        ids.push(v);
      }
    }

    if (ids.length === 0) return;

    // Deduplicate ids (string key)
    const seen = new Set();
    const uniq = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const key = id && typeof id === "object" ? String(id) : String(id);
      if (seen.has(key)) continue;
      seen.add(key);
      uniq.push(id);
    }

    // Fetch related docs. Concurrent relation loads with the same query shape
    // are coalesced through the request-scoped batch registry.
    const fetchRelated = async (keys) => {
      const qb = RelatedModel.query();
      if (this._lean) qb.lean(true);
      if (config.match) qb.where(config.match);
      if (config.select) qb.select(config.select);
      if (config.sort) qb.orderBy(config.sort);
      if (config.populate) qb.populate(config.populate);
      qb.whereIn(foreignField, keys);
      return qb.get();
    };
    const context = getMongoContext() || {};
    const shape = {
      ownerModel: this.modelClass?.name || null,
      relatedModel: RelatedModel.name,
      database: RelatedModel.database || this.collection?.dbName || this.collection?.db?.databaseName || null,
      collection: RelatedModel.collection || RelatedModel.collectionName || null,
      foreignField,
      match: config.match || null,
      select: config.select || null,
      sort: config.sort || null,
      populate: config.populate || null,
      lean: this._lean,
      tenantId: context.tenantId ?? null,
    };
    const registry = getRelationBatchRegistry({
      onNPlusOne: (diagnostic) => {
        const payload = { ...diagnostic, relation: as, ownerModel: this.modelClass?.name || null, relatedModel: RelatedModel.name };
        try { this.collection?.client?.emit?.('relationNPlusOne', payload); } catch {}
        try { this.collection?.client?.flightRecorder?.record?.('relationNPlusOne', payload); } catch {}
      },
    });
    const relatedDocs = registry
      ? await registry.load({
          signature: relationBatchSignature(shape),
          shape,
          keys: uniq,
          loader: fetchRelated,
          keyOf: (row) => getPath(row?._doc || row || {}, foreignField),
        })
      : await fetchRelated(uniq);

    // Index related docs by foreignField
    const map = new Map();
    for (let i = 0; i < relatedDocs.length; i++) {
      const r = relatedDocs[i];
      const base = r && r._doc ? r._doc : r;
      const id = base ? getPath(base, foreignField) : null;
      if (id === undefined || id === null) continue;
      const key = String(id);
      if (justOne) map.set(key, r);
      else {
        const list = map.get(key) || [];
        list.push(r);
        map.set(key, list);
      }
    }

    // Assign populated values
    for (let i = 0; i < docs.length; i++) {
      const doc = docs[i];
      const base = doc && doc._doc ? doc._doc : doc;
      if (!base) continue;

      const v = getPath(base, localField);
      if (v === undefined || v === null) {
        setPath(base, as, justOne ? null : EMPTY_ARRAY);
        continue;
      }

      if (Array.isArray(v)) {
        const assigned = [];
        for (let j = 0; j < v.length; j++) {
          const got = map.get(String(v[j]));
          if (got !== undefined) {
            if (Array.isArray(got)) assigned.push(...got);
            else assigned.push(got);
          }
        }
        setPath(base, as, config.limit ? assigned.slice(0, Number(config.limit)) : assigned);
      } else {
        const assigned = justOne ? (map.get(String(v)) || null) : (map.get(String(v)) || []);
        setPath(base, as, !justOne && config.limit ? assigned.slice(0, Number(config.limit)) : assigned);
      }
      if (doc && doc._doc) {
        if (!doc._relations) Object.defineProperty(doc, "_relations", { value: new Set(), configurable: true });
        doc._relations.add(as);
      }
    }
  }

  _applyRelationAggregates(docs) {
    for (const aggregate of this._relationAggregates || []) {
      for (const doc of docs) {
        const base = doc && doc._doc ? doc._doc : doc;
        const value = base?.[aggregate.path];
        const count = Array.isArray(value) ? value.length : (value == null ? 0 : 1);
        base[aggregate.as] = aggregate.type === "exists" ? count > 0 : count;
      }
    }
  }

  _cacheTags() {
    const namespace = this.collection?.namespace || `${this.collection?.dbName || this.collection?.db?.databaseName || "test"}.${this.collection?.collectionName || this.collection?.name || "unknown"}`;
    const dot = String(namespace).indexOf(".");
    const database = dot === -1 ? "test" : String(namespace).slice(0, dot);
    const tags = [`db:${database}`, `collection:${namespace}`];
    const tenantId = getMongoContext()?.tenantId;
    if (tenantId !== undefined && tenantId !== null) tags.push(`tenant:${tenantId}`);
    if (this.modelClass?.name) tags.push(`model:${this.modelClass.name}`);
    return tags;
  }

  // Helper: Generate a unique hash for this query state
  _generateCacheKey(built = null) {
    const sig = built || this.build();
    const context = getMongoContext() || {};
    const client = this.collection?.client;
    const modelVersion = this.modelClass?.schemaVersion || this.modelClass?.version || 1;
    return "qry:" + canonicalHash({
      client: client?.options?.appName || client?.url || "rawmongo",
      db: this.collection?.dbName || this.collection?.db?.databaseName,
      collection: this.collection.collectionName,
      tenant: context.tenantId ?? null,
      kind: sig.kind,
      filter: sig.kind === "find" ? sig.filter : this._effectiveFilter(),
      options: sig.kind === "find" ? sig.options : this._options,
      pipeline: sig.kind === "aggregate" ? sig.pipeline : this._pipeline,
      readPreference: this._options.readPreference || this.collection?.db?.readPreference || null,
      lean: this._lean,
      populate: this._populates || null,
      model: this.modelClass?.name || null,
      modelVersion,
    });
  }
}

QueryBuilder.TENANT_BYPASS = Symbol.for("rawmongo.tenant.bypass");
