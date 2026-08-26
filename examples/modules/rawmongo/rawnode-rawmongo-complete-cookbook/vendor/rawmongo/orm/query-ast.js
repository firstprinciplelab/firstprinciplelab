'use strict';

import { canonicalHash } from '../utils/canonical.js';
import { deepClone } from '../utils/document.js';

function freeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  if (Array.isArray(value)) { for (const item of value) freeze(item); return Object.freeze(value); }
  for (const item of Object.values(value)) freeze(item);
  return Object.freeze(value);
}

function normalizeScopes(builder) {
  const scopes = [];
  for (const [name, scope] of builder._globalScopes || []) {
    if (builder._disabledScopes?.has?.(name)) continue;
    const predicate = builder._scopeDocument(scope);
    if (predicate && Object.keys(predicate).length) scopes.push(freeze({ name, predicate: deepClone(predicate), protected: true }));
  }
  return Object.freeze(scopes);
}

/**
 * Immutable query intent. Security predicates are structurally separated from
 * application predicates and cannot be erased by normal AST transformations.
 */
export class QueryAst {
  constructor(input = {}) {
    this.kind = input.kind || 'find';
    this.collection = input.collection || null;
    this.model = input.model || null;
    this.security = Object.freeze([...(input.security || [])]);
    this.predicate = freeze(deepClone(input.predicate || {}));
    this.pipeline = freeze(deepClone(input.pipeline || []));
    this.options = freeze(deepClone(input.options || {}));
    this.relations = freeze(deepClone(input.relations || []));
    this.relationAggregates = freeze(deepClone(input.relationAggregates || []));
    this.execution = freeze(deepClone(input.execution || {}));
    this.cache = freeze(deepClone(input.cache || {}));
    this.metadata = freeze(deepClone(input.metadata || {}));
    this.fingerprint = canonicalHash(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  effectivePredicate() {
    const clauses = this.security.map((entry) => entry.predicate);
    if (this.predicate && Object.keys(this.predicate).length) clauses.push(this.predicate);
    if (!clauses.length) return {};
    if (clauses.length === 1) return deepClone(clauses[0]);
    return { $and: deepClone(clauses) };
  }

  compile() {
    const filter = this.effectivePredicate();
    if (this.kind !== 'aggregate') return { kind: 'find', filter, options: deepClone(this.options) };
    const options = deepClone(this.options);
    const pipeline = [{ $match: filter }, ...deepClone(this.pipeline)];
    if (options.sort) pipeline.push({ $sort: options.sort });
    if (options.skip) pipeline.push({ $skip: options.skip });
    if (options.limit) pipeline.push({ $limit: options.limit });
    if (options.projection) pipeline.push({ $project: options.projection });
    return { kind: 'aggregate', pipeline, options };
  }

  withPredicate(predicate, options = {}) {
    const mode = options.mode || 'and';
    const current = this.predicate && Object.keys(this.predicate).length ? this.predicate : null;
    const next = !current ? predicate : mode === 'or' ? { $or: [current, predicate] } : { $and: [current, predicate] };
    return new QueryAst({ ...this.toJSON({ fingerprint: false }), predicate: next });
  }

  withExecution(policy = {}) {
    return new QueryAst({ ...this.toJSON({ fingerprint: false }), execution: { ...this.execution, ...policy } });
  }

  toJSON(options = {}) {
    const output = {
      kind: this.kind,
      collection: this.collection,
      model: this.model,
      security: this.security,
      predicate: this.predicate,
      pipeline: this.pipeline,
      options: this.options,
      relations: this.relations,
      relationAggregates: this.relationAggregates,
      execution: this.execution,
      cache: this.cache,
      metadata: this.metadata,
    };
    if (options.fingerprint !== false) output.fingerprint = this.fingerprint;
    return output;
  }

  static fromBuilder(builder, options = {}) {
    if (!builder) throw new TypeError('QueryAst.fromBuilder(builder) requires a QueryBuilder.');
    return new QueryAst({
      kind: builder._isAggregation ? 'aggregate' : 'find',
      collection: builder.collection?.collectionName || builder.collection?.namespace || null,
      model: builder.modelClass?.name || null,
      security: normalizeScopes(builder),
      predicate: builder._filter,
      pipeline: builder._pipeline,
      options: builder._options,
      relations: builder._populates || [],
      relationAggregates: builder._relationAggregates || [],
      execution: builder._queryBudget || {},
      cache: { ttl: builder._cacheTTL || 0, tags: builder._cacheTags?.() || [] },
      metadata: options.metadata || {},
    });
  }
}

/** Reusable, composable domain query contract. */
export class QuerySpecification {
  constructor(options = {}) {
    this.name = String(options.name || 'anonymous');
    this.predicate = freeze(deepClone(options.predicate || options.filter || {}));
    this.projection = options.projection ? freeze(deepClone(options.projection)) : null;
    this.sort = options.sort ? freeze(deepClone(options.sort)) : null;
    this.limit = options.limit == null ? null : Math.max(0, Number(options.limit) || 0);
    this.policy = freeze(deepClone(options.policy || options.budget || {}));
    this.cache = freeze(deepClone(options.cache || {}));
    this.relations = freeze(deepClone(options.relations || []));
    this.metadata = freeze(deepClone(options.metadata || {}));
    this.fingerprint = canonicalHash(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  apply(builder) {
    if (!builder || typeof builder.where !== 'function') throw new TypeError('QuerySpecification.apply(builder) requires a QueryBuilder.');
    if (Object.keys(this.predicate).length) builder.where(deepClone(this.predicate));
    if (this.projection) builder.project(deepClone(this.projection));
    if (this.sort) builder.orderBy(deepClone(this.sort));
    if (this.limit != null) builder.limit(this.limit);
    if (Object.keys(this.policy).length) builder.budget(this.policy);
    if (this.cache.ttl && typeof builder.cache === 'function') builder.cache(this.cache.ttl);
    if (this.relations.length) builder.populate(deepClone(this.relations));
    return builder;
  }

  and(other) {
    const rhs = other instanceof QuerySpecification ? other : new QuerySpecification(other);
    return new QuerySpecification({
      name: `${this.name}&${rhs.name}`,
      predicate: { $and: [this.predicate, rhs.predicate] },
      policy: { ...this.policy, ...rhs.policy },
      metadata: { ...this.metadata, ...rhs.metadata },
    });
  }

  or(other) {
    const rhs = other instanceof QuerySpecification ? other : new QuerySpecification(other);
    return new QuerySpecification({
      name: `${this.name}|${rhs.name}`,
      predicate: { $or: [this.predicate, rhs.predicate] },
      policy: { ...this.policy, ...rhs.policy },
      metadata: { ...this.metadata, ...rhs.metadata },
    });
  }

  toJSON(options = {}) {
    const output = { name: this.name, predicate: this.predicate, projection: this.projection, sort: this.sort, limit: this.limit, policy: this.policy, cache: this.cache, relations: this.relations, metadata: this.metadata };
    if (options.fingerprint !== false) output.fingerprint = this.fingerprint;
    return output;
  }
}

export function defineSpecification(name, options = {}) { return new QuerySpecification({ name, ...options }); }
export default QueryAst;
