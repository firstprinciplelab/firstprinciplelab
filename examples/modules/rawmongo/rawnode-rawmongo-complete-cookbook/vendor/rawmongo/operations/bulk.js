'use strict';

import BSON from '#bson';
import { RawMongoWriteError, normalizeMongoError } from '../errors.js';

const DEFAULT_MAX_BSON = 16 * 1024 * 1024;
const DEFAULT_MAX_MESSAGE = 48 * 1024 * 1024;
const DEFAULT_MAX_BATCH = 100_000;
const MESSAGE_RESERVE = 16 * 1024;

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function hasOperatorKey(document) { return Object.keys(document || {}).some((key) => key.startsWith('$')); }
function bsonSize(document) {
  try { return BSON.serialize(document).length; }
  catch (error) { throw new TypeError(`Bulk operation contains a value that cannot be serialized: ${error.message}`); }
}

export function assertReplacementDocument(replacement) {
  if (!isObject(replacement)) throw new TypeError('Replacement document must be a non-array object.');
  if (hasOperatorKey(replacement)) throw new TypeError('Replacement document cannot contain top-level update operators.');
  return replacement;
}

function normalizeInsert(value, index, ObjectId) {
  if (!isObject(value?.document)) throw new TypeError(`bulkWrite operation ${index}: insertOne.document must be an object.`);
  const document = value.document;
  if (document._id == null) document._id = new ObjectId();
  return { type: 'insert', index, entry: document, insertedId: document._id };
}

function updateEntry(value, index, { multi, replacement = false }) {
  if (!isObject(value?.filter)) throw new TypeError(`bulkWrite operation ${index}: filter must be an object.`);
  const update = replacement ? assertReplacementDocument(value.replacement) : value.update;
  if (!replacement && !(isObject(update) || Array.isArray(update))) {
    throw new TypeError(`bulkWrite operation ${index}: update must be a document or pipeline.`);
  }
  const entry = {
    q: value.filter,
    u: update,
    upsert: value.upsert === true,
    multi,
  };
  for (const key of ['collation', 'arrayFilters', 'hint']) if (value[key] !== undefined) entry[key] = value[key];
  return { type: 'update', index, entry };
}

function deleteEntry(value, index, limit) {
  if (!isObject(value?.filter)) throw new TypeError(`bulkWrite operation ${index}: filter must be an object.`);
  const entry = { q: value.filter, limit };
  for (const key of ['collation', 'hint']) if (value[key] !== undefined) entry[key] = value[key];
  return { type: 'delete', index, entry };
}

export function normalizeBulkOperations(operations, ObjectId) {
  if (!Array.isArray(operations)) throw new TypeError('Collection.bulkWrite(operations): operations must be an array.');
  return operations.map((operation, index) => {
    if (!isObject(operation)) throw new TypeError(`bulkWrite operation ${index} must be an object.`);
    if (operation.insertOne) return normalizeInsert(operation.insertOne, index, ObjectId);
    if (operation.updateOne) return updateEntry(operation.updateOne, index, { multi: false });
    if (operation.updateMany) return updateEntry(operation.updateMany, index, { multi: true });
    if (operation.replaceOne) return updateEntry(operation.replaceOne, index, { multi: false, replacement: true });
    if (operation.deleteOne) return deleteEntry(operation.deleteOne, index, 1);
    if (operation.deleteMany) return deleteEntry(operation.deleteMany, index, 0);
    throw new TypeError(`bulkWrite operation ${index} has an unsupported operation type.`);
  });
}

function batchLimits(capabilities = {}, options = {}) {
  return {
    maxBsonObjectSize: Math.max(1024, Number(options.maxBsonObjectSize ?? capabilities.maxBsonObjectSize ?? DEFAULT_MAX_BSON)),
    maxMessageSizeBytes: Math.max(16 * 1024, Number(options.maxMessageSizeBytes ?? capabilities.maxMessageSizeBytes ?? DEFAULT_MAX_MESSAGE)),
    maxWriteBatchSize: Math.max(1, Number(options.maxWriteBatchSize ?? capabilities.maxWriteBatchSize ?? DEFAULT_MAX_BATCH) | 0),
  };
}

function pushEntry(batches, current, operation, limits) {
  const size = bsonSize(operation.entry);
  if (size > limits.maxBsonObjectSize) {
    throw new RangeError(`Bulk operation ${operation.index} is ${size} bytes and exceeds maxBsonObjectSize ${limits.maxBsonObjectSize}.`);
  }
  const maxPayload = Math.max(1024, limits.maxMessageSizeBytes - MESSAGE_RESERVE);
  const cannotFit = current.entries.length >= limits.maxWriteBatchSize || (current.bytes + size > maxPayload && current.entries.length > 0);
  if (cannotFit) {
    batches.push(current);
    current = { type: operation.type, entries: [], indexes: [], bytes: 0, insertedIds: Object.create(null) };
  }
  current.entries.push(operation.entry);
  current.indexes.push(operation.index);
  current.bytes += size;
  if (operation.type === 'insert') current.insertedIds[operation.index] = operation.insertedId;
  return current;
}

export function planBulkWrite(operations, capabilities = {}, options = {}) {
  const limits = batchLimits(capabilities, options);
  const ordered = options.ordered !== false;
  const groups = [];

  if (ordered) {
    let current = null;
    for (const operation of operations) {
      if (!current || current.type !== operation.type) {
        if (current?.entries.length) groups.push(current);
        current = { type: operation.type, entries: [], indexes: [], bytes: 0, insertedIds: Object.create(null) };
      }
      current = pushEntry(groups, current, operation, limits);
    }
    if (current?.entries.length) groups.push(current);
  } else {
    for (const type of ['insert', 'update', 'delete']) {
      let current = { type, entries: [], indexes: [], bytes: 0, insertedIds: Object.create(null) };
      for (const operation of operations) {
        if (operation.type !== type) continue;
        current = pushEntry(groups, current, operation, limits);
      }
      if (current.entries.length) groups.push(current);
    }
  }

  return Object.freeze({ ordered, limits: Object.freeze(limits), batches: groups });
}

function rawResult(error) {
  return error?.result || error?.details || error?.cause?.result || error?.cause?.details || null;
}
function mappedWriteErrors(result, batch, cause = null) {
  const errors = [];
  for (const item of result?.writeErrors || cause?.writeErrors || []) {
    const relative = Number(item.index) || 0;
    errors.push({ ...item, index: batch.indexes[relative] ?? relative, batchIndex: relative });
  }
  return errors;
}

export function createBulkWriteResult() {
  return {
    acknowledged: true,
    insertedCount: 0,
    matchedCount: 0,
    modifiedCount: 0,
    deletedCount: 0,
    upsertedCount: 0,
    insertedIds: Object.create(null),
    upsertedIds: Object.create(null),
    writeErrors: [],
    writeConcernErrors: [],
    errorLabels: [],
    batches: [],
  };
}

function relativeErrorIndexes(writeErrors = []) {
  const indexes = new Set();
  for (const error of writeErrors) {
    const value = Number(error?.batchIndex ?? error?.index);
    if (Number.isInteger(value) && value >= 0) indexes.add(value);
  }
  return indexes;
}

function successfulInsertIndexes(batch, result, writeErrors, ordered) {
  if (result?.acknowledged === false) return batch.indexes.slice();
  const failed = relativeErrorIndexes(writeErrors);
  if (!failed.size) return batch.indexes.slice();
  if (ordered) {
    const firstFailure = Math.min(...failed);
    return batch.indexes.slice(0, firstFailure);
  }
  return batch.indexes.filter((_original, relative) => !failed.has(relative));
}

function applyBatchResult(acc, batch, result, options = {}) {
  const acknowledged = result?.acknowledged !== false;
  if (!acknowledged) acc.acknowledged = false;
  const n = acknowledged ? Number(result?.n ?? 0) : 0;
  if (batch.type === 'insert') {
    const successful = successfulInsertIndexes(batch, result, options.writeErrors, options.ordered !== false);
    const reported = acknowledged
      ? (Number.isFinite(n) && n >= 0 ? n : successful.length)
      : 0;
    acc.insertedCount += Math.min(successful.length, reported || successful.length);
    for (const original of successful) {
      if (Object.prototype.hasOwnProperty.call(batch.insertedIds, original)) {
        acc.insertedIds[original] = batch.insertedIds[original];
      }
    }
  } else if (batch.type === 'update') {
    const upserted = acknowledged && Array.isArray(result?.upserted) ? result.upserted : [];
    acc.upsertedCount += upserted.length;
    acc.matchedCount += Math.max(0, n - upserted.length);
    acc.modifiedCount += acknowledged ? Number(result?.nModified ?? 0) : 0;
    for (const item of upserted) {
      const original = batch.indexes[Number(item.index) || 0];
      if (original !== undefined) acc.upsertedIds[original] = item._id;
    }
  } else if (batch.type === 'delete') {
    acc.deletedCount += n;
  }
}

function commandFor(collectionName, batch, options) {
  const command = { ordered: options.ordered !== false };
  let identifier;
  if (batch.type === 'insert') { command.insert = collectionName; identifier = 'documents'; }
  else if (batch.type === 'update') { command.update = collectionName; identifier = 'updates'; }
  else { command.delete = collectionName; identifier = 'deletes'; }
  for (const key of ['writeConcern', 'bypassDocumentValidation', 'comment', 'let']) {
    if (options[key] !== undefined) command[key] = options[key];
  }
  return { command, identifier };
}

export async function executeBulkPlan(collection, plan, options = {}) {
  const result = createBulkWriteResult();
  for (let batchNumber = 0; batchNumber < plan.batches.length; batchNumber++) {
    const batch = plan.batches[batchNumber];
    const { command, identifier } = commandFor(collection.collectionName, batch, { ...options, ordered: plan.ordered });
    try {
      const response = await collection.execute(command, {
        ...options,
        ordered: plan.ordered,
        documents: batch.entries,
        identifier,
      });
      applyBatchResult(result, batch, response, { ordered: plan.ordered, writeErrors: [] });
      result.batches.push({
        batch: batchNumber, type: batch.type, indexes: batch.indexes.slice(),
        count: batch.entries.length, acknowledged: response?.acknowledged !== false, ok: true,
      });
    } catch (error) {
      const normalized = normalizeMongoError(error, { dbName: collection.dbName, collectionName: collection.collectionName, phase: 'bulkWrite' });
      const response = rawResult(normalized) || rawResult(error) || {};
      const errors = mappedWriteErrors(response, batch, normalized);
      applyBatchResult(result, batch, response, { ordered: plan.ordered, writeErrors: errors });
      if (!errors.length) errors.push({ index: batch.indexes[0], code: normalized.mongoCode || normalized.code, errmsg: normalized.message, cause: normalized });
      result.writeErrors.push(...errors);
      for (const label of response.errorLabels || normalized.errorLabels || normalized.labels || []) {
        if (!result.errorLabels.includes(label)) result.errorLabels.push(label);
      }
      if (response.writeConcernError || normalized.writeConcernError) result.writeConcernErrors.push(response.writeConcernError || normalized.writeConcernError);
      result.batches.push({ batch: batchNumber, type: batch.type, indexes: batch.indexes.slice(), count: batch.entries.length, ok: false, error: normalized });
      if (plan.ordered) {
        normalized.partialResult = result;
        normalized.writeErrors = errors;
        throw normalized;
      }
    }
  }
  return result;
}

export function finalizeBulkWriteResult(result, options = {}) {
  const hasErrors = result.writeErrors.length > 0 || result.writeConcernErrors.length > 0;
  Object.defineProperty(result, 'ok', { value: hasErrors ? 0 : 1, enumerable: false });
  if (hasErrors && options.throwOnError === true) {
    throw new RawMongoWriteError('Bulk write completed with one or more errors.', {
      writeErrors: result.writeErrors,
      writeConcernError: result.writeConcernErrors[0] || null,
      partialResult: result,
      details: result,
      phase: 'bulkWrite',
      delivery: 'serverRejected',
    });
  }
  return result;
}
