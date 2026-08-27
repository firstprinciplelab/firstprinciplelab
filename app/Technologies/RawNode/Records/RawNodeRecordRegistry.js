'use strict';

import RAWNODE_PRIMITIVE_RECORDS from './RawNodePrimitiveRecords.js';
import RAWNODE_RELEASE_RECORDS from './RawNodeReleaseRecords.js';
import {
  RAWNODE_BENCHMARK_RECORDS,
  RAWNODE_PRODUCTION_VALIDATION_RECORDS,
} from './RawNodeEvidenceRecords.js';
import RAWNODE_CAPABILITY_GAP_RECORDS from './RawNodeCapabilityGapRecords.js';
import RAWNODE_GOVERNANCE_DECISION_RECORDS from './RawNodeGovernanceRecords.js';
import {
  RAWNODE_RECORD_TYPES,
  RAWNODE_RECORD_TYPE_LABELS,
  deepFreeze,
  recordTypeLabel,
} from './RawNodeRecordTypes.js';

const RELATIONSHIP_TYPES = Object.freeze({
  primitives: 'primitive',
  releases: 'release',
  benchmarks: 'benchmark',
  productionValidations: 'production-validation',
  capabilityGaps: 'capability-gap',
  governanceDecisions: 'governance-decision',
});

const RECORDS = Object.freeze([
  ...RAWNODE_PRIMITIVE_RECORDS,
  ...RAWNODE_RELEASE_RECORDS,
  ...RAWNODE_BENCHMARK_RECORDS,
  ...RAWNODE_PRODUCTION_VALIDATION_RECORDS,
  ...RAWNODE_CAPABILITY_GAP_RECORDS,
  ...RAWNODE_GOVERNANCE_DECISION_RECORDS,
]);

export class RawNodeRecordRegistry {
  #records;
  #byId;
  #byType;
  #lookups;
  #byPath;
  #revisions;
  #revisionById;
  #summary;

  constructor(records = RECORDS) {
    this.#records = Object.freeze([...records]);
    this.#byId = new Map();
    this.#byType = new Map(RAWNODE_RECORD_TYPES.map((type) => [type, []]));
    this.#lookups = new Map(RAWNODE_RECORD_TYPES.map((type) => [type, new Map()]));
    this.#byPath = new Map();
    this.#revisions = [];
    this.#revisionById = new Map();

    this.#index();
    this.#validateRelationships();
    this.#summary = deepFreeze(this.#buildSummary());
    Object.freeze(this);
  }

  all(type = null) {
    if (type == null) return this.#records;
    return Object.freeze([...(this.#byType.get(String(type)) || [])]);
  }

  find(type, value) {
    const lookup = this.#lookups.get(String(type));
    if (!lookup) return null;
    const id = lookup.get(normalizeLookup(value));
    return id ? this.#byId.get(id) || null : null;
  }

  byId(id) {
    return this.#byId.get(String(id)) || null;
  }

  byPath(path) {
    return this.#byPath.get(String(path)) || null;
  }

  revision(id) {
    return this.#revisionById.get(String(id)) || null;
  }

  revisions(recordId = null) {
    if (recordId == null) return Object.freeze([...this.#revisions]);
    return Object.freeze(this.#revisions.filter((entry) => entry.recordId === String(recordId)));
  }

  history(recordOrId) {
    const record = typeof recordOrId === 'string'
      ? this.byId(recordOrId)
      : recordOrId;
    if (!record) return Object.freeze([]);
    return this.revisions(record.id);
  }

  related(recordOrId) {
    const record = typeof recordOrId === 'string'
      ? this.byId(recordOrId)
      : recordOrId;
    if (!record) return emptyRelated();

    const output = {};
    for (const [key] of Object.entries(RELATIONSHIP_TYPES)) {
      output[key] = Object.freeze(
        (record.relationships?.[key] || [])
          .map((id) => this.byId(id))
          .filter(Boolean),
      );
    }
    return deepFreeze(output);
  }

  snapshot() {
    return this.#summary;
  }

  typeLabel(type) {
    return recordTypeLabel(type);
  }

  #index() {
    const ids = new Set();
    const paths = new Set();
    const revisionIds = new Set();

    for (const record of this.#records) {
      if (ids.has(record.id)) throw registryError(`Duplicate RawNode record id '${record.id}'.`);
      if (paths.has(record.canonicalPath)) throw registryError(`Duplicate RawNode canonical path '${record.canonicalPath}'.`);
      ids.add(record.id);
      paths.add(record.canonicalPath);
      this.#byId.set(record.id, record);
      this.#byPath.set(record.canonicalPath, record);
      this.#byType.get(record.type).push(record);

      const lookup = this.#lookups.get(record.type);
      for (const candidate of [record.id, record.slug, ...(record.aliases || [])]) {
        const key = normalizeLookup(candidate);
        const existing = lookup.get(key);
        if (existing && existing !== record.id) {
          throw registryError(`RawNode ${record.type} lookup '${candidate}' conflicts between '${existing}' and '${record.id}'.`);
        }
        lookup.set(key, record.id);
      }

      for (const sourceRevision of record.revisions || []) {
        if (revisionIds.has(sourceRevision.id)) {
          throw registryError(`Duplicate RawNode revision id '${sourceRevision.id}'.`);
        }
        revisionIds.add(sourceRevision.id);
        const entry = deepFreeze({
          ...sourceRevision,
          type: 'revision',
          recordId: record.id,
          recordType: record.type,
          recordTypeLabel: recordTypeLabel(record.type),
          recordTitle: record.title,
          recordPath: record.canonicalPath,
          canonicalPath: `/technologies/rawnode/revisions/${sourceRevision.id}`,
        });
        this.#revisions.push(entry);
        this.#revisionById.set(entry.id, entry);
      }
    }

    for (const [type, records] of this.#byType) {
      records.sort((left, right) => (
        String(left.updatedAt).localeCompare(String(right.updatedAt)) * -1
        || String(left.title).localeCompare(String(right.title))
      ));
      this.#byType.set(type, Object.freeze(records));
    }

    this.#revisions.sort((left, right) => (
      String(right.recordedAt).localeCompare(String(left.recordedAt))
      || String(left.recordType).localeCompare(String(right.recordType))
      || String(left.recordTitle).localeCompare(String(right.recordTitle))
    ));
    this.#revisions = Object.freeze(this.#revisions);
  }

  #validateRelationships() {
    for (const record of this.#records) {
      for (const [key, expectedType] of Object.entries(RELATIONSHIP_TYPES)) {
        for (const id of record.relationships?.[key] || []) {
          const related = this.#byId.get(id);
          if (!related) {
            throw registryError(`Record '${record.id}' references missing ${key} record '${id}'.`);
          }
          if (related.type !== expectedType) {
            throw registryError(
              `Record '${record.id}' relationship '${key}' expects '${expectedType}', received '${related.type}' from '${id}'.`,
            );
          }
        }
      }
    }
  }

  #buildSummary() {
    const counts = Object.fromEntries(
      RAWNODE_RECORD_TYPES.map((type) => [type, this.#byType.get(type).length]),
    );
    const primitiveRecords = this.#byType.get('primitive');
    const sourceVerified = primitiveRecords.filter((entry) => entry.data.source.status === 'verified-package-entrypoint').length;
    const sourceUnreconciled = primitiveRecords.length - sourceVerified;
    const releases = this.#byType.get('release');
    const benchmarks = this.#byType.get('benchmark');
    const production = this.#byType.get('production-validation');

    return {
      schemaVersion: 1,
      totalRecords: this.#records.length,
      revisionCount: this.#revisions.length,
      counts,
      primitiveCount: counts.primitive,
      sourceRelationshipCount: sourceVerified,
      sourceRelationshipUnreconciledCount: sourceUnreconciled,
      approvedReleaseCount: releases.filter((entry) => entry.status === 'published').length,
      sourceCandidateReleaseCount: releases.filter((entry) => entry.status === 'source-candidate').length,
      approvedBenchmarkResultCount: benchmarks.filter((entry) => entry.data.resultStatus === 'approved-public-result').length,
      benchmarkMethodologyCount: benchmarks.filter((entry) => entry.data.evidenceClass === 'benchmark-methodology').length,
      benchmarkPlanCount: benchmarks.filter((entry) => entry.data.evidenceClass === 'benchmark-plan').length,
      productionValidatedCount: production.filter((entry) => entry.data.productionValidated === true).length,
      preProductionValidationCount: production.filter((entry) => entry.data.productionValidated !== true).length,
      typeLabels: RAWNODE_RECORD_TYPE_LABELS,
    };
  }
}

function normalizeLookup(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
}

function emptyRelated() {
  return deepFreeze(Object.fromEntries(
    Object.keys(RELATIONSHIP_TYPES).map((key) => [key, Object.freeze([])]),
  ));
}

function registryError(message) {
  const error = new Error(message);
  error.name = 'RawNodeRecordRegistryError';
  error.code = 'RAWNODE_RECORD_REGISTRY_INVALID';
  return error;
}

export const RAWNODE_RECORD_REGISTRY = new RawNodeRecordRegistry();
export const RAWNODE_RECORD_SUMMARY = RAWNODE_RECORD_REGISTRY.snapshot();

export default RAWNODE_RECORD_REGISTRY;
