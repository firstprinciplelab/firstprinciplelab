'use strict';

import { canonicalHash, canonicalize } from '../../utils/canonical.js';

const INDEX_OPTION_KEYS = Object.freeze([
  'unique', 'sparse', 'expireAfterSeconds', 'partialFilterExpression', 'collation',
  'wildcardProjection', 'hidden', 'weights', 'default_language', 'language_override',
  'textIndexVersion', '2dsphereIndexVersion', 'bits', 'min', 'max', 'bucketSize',
  'storageEngine', 'clustered',
]);
const COLLECTION_OPTION_KEYS = Object.freeze([
  'validator', 'validationLevel', 'validationAction', 'capped', 'size', 'max',
  'timeseries', 'expireAfterSeconds', 'clusteredIndex', 'collation',
  'changeStreamPreAndPostImages', 'storageEngine',
]);

function pick(source, keys) {
  const output = Object.create(null);
  for (const key of keys) if (source?.[key] !== undefined) output[key] = source[key];
  return output;
}
function indexKey(index) { return index?.key || index?.keys || index?.fields || {}; }
function indexKeyEntries(index) {
  const key = indexKey(index);
  return Object.freeze((Array.isArray(key) ? key : Object.entries(key)).map((entry) => Object.freeze(Array.isArray(entry) ? [String(entry[0]), entry[1]] : [String(entry), 1])));
}
function indexName(index) {
  const explicit = index?.options?.name || index?.name;
  if (explicit) return String(explicit);
  return indexKeyEntries(index).map(([field, direction]) => `${field}_${direction}`).join('_');
}
function normalizedIndex(index) {
  const source = index?.options ? { ...index, ...index.options } : index || {};
  const keyEntries = indexKeyEntries(index);
  return Object.freeze({ name: indexName(index), key: Object.freeze(Object.fromEntries(keyEntries)), keyEntries, options: pick(source, INDEX_OPTION_KEYS) });
}
function normalizedCollectionOptions(options) { return Object.freeze(pick(options || {}, COLLECTION_OPTION_KEYS)); }
function equivalent(left, right) { return canonicalize(left) === canonicalize(right); }
function change(type, safety, details, evidence = null) { return Object.freeze({ type, safety, details: Object.freeze(details || {}), evidence: evidence ? Object.freeze(evidence) : null }); }
function summarize(changes) {
  return Object.freeze(Object.fromEntries(
    ['safe', 'online', 'review', 'backfill-required', 'index-rebuild', 'collection-rebuild', 'destructive', 'unsupported']
      .map((key) => [key, changes.filter((entry) => entry.safety === key).length]),
  ));
}

/** Canonical, server-default-tolerant desired/actual schema comparison. */
export class SchemaDriftAnalyzer {
  analyze(desired = {}, actual = {}) {
    const changes = [];
    const collection = desired.collection || desired.id || actual.collection || null;
    if (!actual.exists) changes.push(change('createCollection', 'safe', { collection }));

    const desiredOptions = normalizedCollectionOptions(desired.options || desired.collectionOptions);
    const actualOptions = normalizedCollectionOptions(actual.options);
    if (!equivalent(desiredOptions, actualOptions)) {
      changes.push(change('changeCollectionOption', 'review', {
        collection,
        desired: desiredOptions,
        actual: actualOptions,
        desiredHash: canonicalHash(desiredOptions),
        actualHash: canonicalHash(actualOptions),
      }));
    }

    const actualIndexes = new Map((actual.indexes || []).map((entry) => {
      const normalized = normalizedIndex(entry);
      return [normalized.name, { raw: entry, normalized }];
    }));
    const desiredIndexes = [];
    for (const raw of desired.indexes || []) {
      const normalized = normalizedIndex(raw);
      desiredIndexes.push(normalized);
      const current = actualIndexes.get(normalized.name);
      if (!current) {
        changes.push(change('createIndex', 'online', { collection, name: normalized.name, index: normalized }));
      } else if (!equivalent(current.normalized, normalized)) {
        changes.push(change('rebuildIndex', 'index-rebuild', {
          collection,
          name: normalized.name,
          desired: normalized,
          actual: current.normalized,
          desiredHash: canonicalHash(normalized),
          actualHash: canonicalHash(current.normalized),
        }));
      }
      actualIndexes.delete(normalized.name);
    }
    for (const [name, current] of actualIndexes) {
      if (name === '_id_') continue;
      changes.push(change('dropIndex', 'destructive', { collection, name, index: current.normalized }));
    }

    const manifest = Object.freeze({ collection, options: desiredOptions, indexes: Object.freeze(desiredIndexes) });
    return Object.freeze({
      ok: !changes.some((entry) => entry.safety === 'unsupported'),
      safe: !changes.some((entry) => ['destructive', 'unsupported'].includes(entry.safety)),
      collection,
      desiredManifestHash: canonicalHash(manifest),
      actualManifestHash: canonicalHash({ collection, options: actualOptions, indexes: (actual.indexes || []).map(normalizedIndex) }),
      changes: Object.freeze(changes),
      summary: summarize(changes),
    });
  }
}

export { normalizedIndex as normalizeStudioIndex, normalizedCollectionOptions as normalizeStudioCollectionOptions };
export default SchemaDriftAnalyzer;
