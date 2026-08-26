'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { canonicalHash } from '../utils/canonical.js';
import { deepClone } from '../utils/document.js';
import { RawMongoConfigurationError, RawMongoWritePlanError } from '../errors.js';
import { DestructiveIntent, isEmptyMongoFilter } from '../operations/destructive-intent.js';

const BLOCKED_PATH_PARTS = new Set(['__proto__', 'prototype', 'constructor']);
const OPERATOR_METHODS = Object.freeze({
  '$set': 'set', '$setOnInsert': 'setOnInsert', '$unset': 'unset', '$inc': 'increment', '$mul': 'multiply',
  '$min': 'minimum', '$max': 'maximum', '$push': 'push', '$pull': 'pull', '$addToSet': 'addToSet',
  '$rename': 'rename', '$currentDate': 'currentDate',
});

function plain(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
function assertPath(path, name = 'field path') {
  const value = String(path || '').trim();
  if (!value || value.includes('\0') || value.startsWith('$')) throw new RawMongoConfigurationError(`${name} is invalid.`, { code: 'RAWMONGO_WRITE_PATH_INVALID', details: { path } });
  const parts = value.split('.');
  if (parts.some((part) => !part || BLOCKED_PATH_PARTS.has(part))) throw new RawMongoConfigurationError(`${name} contains a blocked path component.`, { code: 'RAWMONGO_WRITE_PATH_BLOCKED', details: { path: value } });
  return value;
}
function pathsConflict(left, right) { return left === right || left.startsWith(`${right}.`) || right.startsWith(`${left}.`); }
function hashIdempotency(value) { return createHash('sha256').update(String(value)).digest('hex'); }

/** Immutable-on-fork, fluent MongoDB mutation compiler with conflict checks. */
export class WritePlan {
  constructor(collection, filter = {}, options = {}) {
    if (!collection || typeof collection.updateOne !== 'function') throw new TypeError('WritePlan requires a RawMongo Collection.');
    if (!plain(filter)) throw new TypeError('WritePlan filter must be a plain object.');
    this.collection = collection;
    this.filter = deepClone(filter);
    this.operators = Object.create(null);
    this.pipelineStages = null;
    this.options = { ...(options || {}) };
    this.expected = null;
    this.reservedPaths = [];
    this.auditContext = null;
    this.idempotencyHash = null;
  }

  clone() {
    const plan = new WritePlan(this.collection, this.filter, this.options);
    plan.operators = deepClone(this.operators);
    plan.pipelineStages = this.pipelineStages ? deepClone(this.pipelineStages) : null;
    plan.expected = this.expected ? { ...this.expected } : null;
    plan.reservedPaths = [...this.reservedPaths];
    plan.auditContext = this.auditContext ? { ...this.auditContext } : null;
    plan.idempotencyHash = this.idempotencyHash;
    return plan;
  }
  fork() { return this.clone(); }

  _operator(name, path, value) {
    if (this.pipelineStages) throw new RawMongoConfigurationError('WritePlan cannot mix update operators with an update pipeline.', { code: 'RAWMONGO_WRITE_PLAN_MIXED_MODES' });
    const field = assertPath(path);
    this._assertNoConflict(field, name);
    this.operators[name] ||= Object.create(null);
    this.operators[name][field] = deepClone(value);
    this.reservedPaths.push(field);
    return this;
  }

  _assertNoConflict(path, operator) {
    for (const existingPath of this.reservedPaths) {
      if (pathsConflict(path, existingPath)) {
        throw new RawMongoConfigurationError(`WritePlan path [${path}] conflicts with reserved path [${existingPath}].`, {
          code: 'RAWMONGO_WRITE_PATH_CONFLICT', details: { path, operator, existingPath },
        });
      }
    }
    for (const [existingOperator, entries] of Object.entries(this.operators)) {
      for (const existingPath of Object.keys(entries || {})) {
        if (pathsConflict(path, existingPath)) {
          throw new RawMongoConfigurationError(`WritePlan path [${path}] conflicts with [${existingPath}] in ${existingOperator}.`, {
            code: 'RAWMONGO_WRITE_PATH_CONFLICT',
            details: { path, operator, existingPath, existingOperator },
          });
        }
      }
    }
  }

  set(path, value) { return this._operator('$set', path, value); }
  setMany(values = {}) { for (const [path, value] of Object.entries(values || {})) this.set(path, value); return this; }
  setOnInsert(path, value) { return this._operator('$setOnInsert', path, value); }
  unset(...paths) { for (const path of paths.flat()) this._operator('$unset', path, ''); return this; }
  increment(path, amount = 1) { return this._operator('$inc', path, Number(amount)); }
  decrement(path, amount = 1) { return this.increment(path, -Number(amount)); }
  multiply(path, amount) { return this._operator('$mul', path, Number(amount)); }
  minimum(path, value) { return this._operator('$min', path, value); }
  maximum(path, value) { return this._operator('$max', path, value); }
  push(path, value, options = {}) {
    const payload = options.each || options.position != null || options.slice != null || options.sort != null
      ? { $each: Array.isArray(options.each) ? options.each : [value], ...(options.position != null ? { $position: Number(options.position) } : {}), ...(options.slice != null ? { $slice: Number(options.slice) } : {}), ...(options.sort != null ? { $sort: options.sort } : {}) }
      : value;
    return this._operator('$push', path, payload);
  }
  pull(path, predicate) { return this._operator('$pull', path, predicate); }
  addToSet(path, value, options = {}) { return this._operator('$addToSet', path, options.each ? { $each: options.each } : value); }
  rename(from, to) {
    if (this.pipelineStages) throw new RawMongoConfigurationError('WritePlan cannot mix update operators with an update pipeline.', { code: 'RAWMONGO_WRITE_PLAN_MIXED_MODES' });
    const source = assertPath(from, 'rename source');
    const target = assertPath(to, 'rename target');
    this._assertNoConflict(source, '$rename');
    this._assertNoConflict(target, '$rename');
    this.operators.$rename ||= Object.create(null);
    this.operators.$rename[source] = target;
    this.reservedPaths.push(source, target);
    return this;
  }
  currentDate(path, type = true) { return this._operator('$currentDate', path, type === 'timestamp' ? { $type: 'timestamp' } : type === 'date' ? { $type: 'date' } : true); }

  pipeline(stages = []) {
    if (Object.keys(this.operators).length) throw new RawMongoConfigurationError('WritePlan cannot mix an update pipeline with update operators.', { code: 'RAWMONGO_WRITE_PLAN_MIXED_MODES' });
    if (!Array.isArray(stages) || stages.some((stage) => !plain(stage) || Object.keys(stage).length !== 1)) throw new TypeError('WritePlan.pipeline(stages) requires one-key stage objects.');
    this.pipelineStages = deepClone(stages);
    return this;
  }

  upsert(enable = true) { this.options.upsert = enable !== false; return this; }
  many(enable = true) { this.options.multi = enable !== false; return this; }
  one() { this.options.multi = false; return this; }
  arrayFilters(filters) { if (!Array.isArray(filters)) throw new TypeError('arrayFilters must be an array.'); this.options.arrayFilters = deepClone(filters); return this; }
  collation(value) { this.options.collation = deepClone(value); return this; }
  hint(value) { this.options.hint = deepClone(value); return this; }
  deadline(timeoutMS) { this.options.timeoutMS = Math.max(1, Number(timeoutMS)); return this; }
  session(value) { this.options.session = value; return this; }
  comment(value) { this.options.comment = value; return this; }
  destructive(intent) { this.options.intent = intent instanceof DestructiveIntent ? intent : new DestructiveIntent(intent || {}); return this; }
  allowAll(reason, options = {}) { this.options.intent = new DestructiveIntent({ reason, operation: 'updateMany', namespace: `${this.collection.dbName}.${this.collection.collectionName}`, ...options }); return this.many(); }

  expectMatches(value) {
    if (plain(value)) this.expected = { ...value };
    else this.expected = { exact: Number(value) };
    return this;
  }
  expectAtLeast(value) { this.expected = { minimum: Number(value) }; return this; }
  expectAtMost(value) { this.expected = { maximum: Number(value) }; return this; }

  audit(reason, options = {}) {
    if (!reason || !String(reason).trim()) throw new TypeError('WritePlan.audit(reason) requires a reason.');
    this.auditContext = { reason: String(reason).trim(), actor: options.actor || null, operationId: options.operationId || randomUUID(), metadata: { ...(options.metadata || {}) } };
    return this;
  }
  idempotency(key) { if (key == null || String(key) === '') throw new TypeError('WritePlan.idempotency(key) requires a value.'); this.idempotencyHash = hashIdempotency(key); return this; }

  compile() {
    const update = this.pipelineStages ? deepClone(this.pipelineStages) : deepClone(this.operators);
    if ((Array.isArray(update) && !update.length) || (!Array.isArray(update) && !Object.keys(update).length)) {
      throw new RawMongoConfigurationError('WritePlan has no mutations.', { code: 'RAWMONGO_WRITE_PLAN_EMPTY' });
    }
    const options = { ...this.options };
    if (this.auditContext || this.idempotencyHash) {
      options.comment = options.comment || {
        rawmongo: {
          writePlan: true,
          reason: this.auditContext?.reason || null,
          actor: this.auditContext?.actor || null,
          operationId: this.auditContext?.operationId || null,
          idempotency: this.idempotencyHash,
        },
      };
    }
    const plan = {
      kind: options.multi === true ? 'updateMany' : 'updateOne',
      namespace: `${this.collection.dbName}.${this.collection.collectionName}`,
      filter: deepClone(this.filter),
      update,
      options,
      expected: this.expected ? Object.freeze({ ...this.expected }) : null,
      broad: isEmptyMongoFilter(this.filter),
      audit: this.auditContext ? Object.freeze({ ...this.auditContext }) : null,
      idempotencyHash: this.idempotencyHash,
    };
    return Object.freeze({ ...plan, fingerprint: canonicalHash({ filter: plan.filter, update: plan.update, expected: plan.expected }) });
  }

  async execute(options = {}) {
    const plan = this.compile();
    if (options.dryRun === true || options.pretend === true) return plan;
    const result = plan.kind === 'updateMany'
      ? await this.collection.updateMany(plan.filter, plan.update, plan.options)
      : await this.collection.updateOne(plan.filter, plan.update, plan.options);
    this._assertExpected(result, plan);
    return result;
  }

  _assertExpected(result, plan) {
    if (!plan.expected) return;
    const matched = Number(result?.matchedCount ?? result?.n ?? 0);
    const { exact, minimum, maximum } = plan.expected;
    const valid = (exact == null || matched === Number(exact))
      && (minimum == null || matched >= Number(minimum))
      && (maximum == null || matched <= Number(maximum));
    if (!valid) {
      throw new RawMongoWritePlanError(`WritePlan matched ${matched} document(s), outside the declared expectation.`, {
        phase: 'postAck',
        delivery: 'acknowledged',
        committed: true,
        postCommit: true,
        result,
        dbName: this.collection.dbName,
        collectionName: this.collection.collectionName,
        remediation: 'Do not repeat the acknowledged write automatically. Reconcile the matched-count expectation against current data.',
        details: { matched, expected: plan.expected, fingerprint: plan.fingerprint },
      });
    }
  }

  static fromUpdate(collection, filter, update, options = {}) {
    const plan = new this(collection, filter, options);
    if (Array.isArray(update)) return plan.pipeline(update);
    for (const [operator, values] of Object.entries(update || {})) {
      const method = OPERATOR_METHODS[operator];
      if (!method || !plain(values)) throw new RawMongoConfigurationError(`Unsupported WritePlan operator [${operator}].`, { code: 'RAWMONGO_WRITE_OPERATOR_UNSUPPORTED' });
      for (const [path, value] of Object.entries(values)) {
        if (operator === '$unset') plan.unset(path);
        else if (operator === '$rename') plan.rename(path, value);
        else if (operator === '$currentDate') {
          const type = value && typeof value === 'object' ? value.$type : value;
          plan.currentDate(path, type);
        } else plan[method](path, value);
      }
    }
    return plan;
  }
}

export function writePlan(collection, filter = {}, options = {}) { return new WritePlan(collection, filter, options); }
export default WritePlan;
