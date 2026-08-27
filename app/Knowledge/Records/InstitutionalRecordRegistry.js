'use strict';

import {
  INSTITUTIONAL_RECORD_TYPES,
  INSTITUTIONAL_RECORD_TYPE_LABELS,
  institutionalRecordTypeLabel,
} from './InstitutionalRecord.js';
import {
  INSTITUTIONAL_RELATIONSHIP_TYPES,
  emptyInstitutionalRelationships,
} from './RecordRelationship.js';
import { deepFreeze } from './RecordAuthority.js';

export class InstitutionalRecordRegistry {
  #records;
  #byId;
  #byPath;
  #byType;
  #lookups;
  #revisions;
  #revisionById;
  #incoming;
  #externalResolvers;
  #summary;

  constructor(records = [], options = {}) {
    this.#records = Object.freeze([...records]);
    this.#byId = new Map();
    this.#byPath = new Map();
    this.#byType = new Map(INSTITUTIONAL_RECORD_TYPES.map((type) => [type, []]));
    this.#lookups = new Map(INSTITUTIONAL_RECORD_TYPES.map((type) => [type, new Map()]));
    this.#revisions = [];
    this.#revisionById = new Map();
    this.#incoming = new Map();
    this.#externalResolvers = Object.freeze({ ...(options.externalResolvers || {}) });

    this.#index();
    this.#validateRelationships();
    this.#buildIncomingIndex();
    this.#summary = deepFreeze(this.#buildSummary());
    Object.freeze(this);
  }

  all(type = null) {
    if (type == null) return this.#records;
    return Object.freeze([...(this.#byType.get(String(type)) || [])]);
  }

  byId(id) {
    return this.#byId.get(String(id)) || null;
  }

  byPath(path) {
    return this.#byPath.get(normalizePath(path)) || null;
  }

  find(type, value) {
    const lookup = this.#lookups.get(String(type));
    if (!lookup) return null;
    const id = lookup.get(normalizeLookup(value));
    return id ? this.byId(id) : null;
  }

  revision(id) {
    return this.#revisionById.get(String(id)) || null;
  }

  revisions(recordId = null) {
    if (recordId == null) return Object.freeze([...this.#revisions]);
    return Object.freeze(this.#revisions.filter((entry) => entry.recordId === String(recordId)));
  }

  history(recordOrId) {
    const record = resolveRecord(this, recordOrId);
    return record ? this.revisions(record.id) : Object.freeze([]);
  }

  related(recordOrId) {
    const record = resolveRecord(this, recordOrId);
    if (!record) return deepFreeze({ ...emptyInstitutionalRelationships(), incoming: Object.freeze([]) });

    const output = {};
    for (const key of Object.keys(INSTITUTIONAL_RELATIONSHIP_TYPES)) {
      output[key] = Object.freeze(
        (record.relationships?.[key] || []).map((id) => this.byId(id)).filter(Boolean),
      );
    }

    const rawnodeResolver = this.#externalResolvers.rawnodeRecords;
    output.rawnodeRecords = Object.freeze(
      (record.relationships?.rawnodeRecords || [])
        .map((id) => typeof rawnodeResolver === 'function' ? rawnodeResolver(id) : null)
        .filter(Boolean),
    );
    output.incoming = Object.freeze([...(this.#incoming.get(record.id) || [])]);
    return deepFreeze(output);
  }

  relatedToRawNode(recordOrId) {
    const id = typeof recordOrId === 'string' ? recordOrId : recordOrId?.id;
    if (!id) return Object.freeze([]);
    return Object.freeze(this.#records.filter((record) => (
      record.relationships?.rawnodeRecords?.includes(String(id))
    )));
  }

  snapshot() {
    return this.#summary;
  }

  typeLabel(type) {
    return institutionalRecordTypeLabel(type);
  }

  #index() {
    const ids = new Set();
    const paths = new Set();
    const revisionIds = new Set();

    for (const record of this.#records) {
      if (ids.has(record.id)) throw registryError(`Duplicate institutional record id '${record.id}'.`);
      const canonicalPath = normalizePath(record.canonicalPath);
      if (paths.has(canonicalPath)) throw registryError(`Duplicate institutional canonical path '${canonicalPath}'.`);
      ids.add(record.id);
      paths.add(canonicalPath);
      this.#byId.set(record.id, record);
      this.#byPath.set(canonicalPath, record);
      this.#byType.get(record.type).push(record);

      const lookup = this.#lookups.get(record.type);
      for (const candidate of [record.id, record.slug, ...(record.aliases || [])]) {
        const key = normalizeLookup(candidate);
        const existing = lookup.get(key);
        if (existing && existing !== record.id) {
          throw registryError(
            `${record.type} lookup '${candidate}' conflicts between '${existing}' and '${record.id}'.`,
          );
        }
        lookup.set(key, record.id);
      }

      for (const sourceRevision of record.revisions || []) {
        if (revisionIds.has(sourceRevision.id)) {
          throw registryError(`Duplicate institutional revision id '${sourceRevision.id}'.`);
        }
        revisionIds.add(sourceRevision.id);
        const entry = deepFreeze({
          ...sourceRevision,
          type: 'revision',
          recordId: record.id,
          recordType: record.type,
          recordTypeLabel: institutionalRecordTypeLabel(record.type),
          recordTitle: record.title,
          recordPath: record.canonicalPath,
          canonicalPath: revisionPath(record.type, sourceRevision.id),
        });
        this.#revisions.push(entry);
        this.#revisionById.set(entry.id, entry);
      }
    }

    for (const [type, records] of this.#byType) {
      records.sort((left, right) => (
        String(right.updatedAt).localeCompare(String(left.updatedAt))
        || String(left.title).localeCompare(String(right.title))
      ));
      this.#byType.set(type, Object.freeze(records));
    }

    this.#revisions.sort((left, right) => (
      String(right.recordedAt).localeCompare(String(left.recordedAt))
      || String(left.recordTitle).localeCompare(String(right.recordTitle))
    ));
    this.#revisions = Object.freeze(this.#revisions);
  }

  #validateRelationships() {
    for (const record of this.#records) {
      for (const [key, expectedType] of Object.entries(INSTITUTIONAL_RELATIONSHIP_TYPES)) {
        for (const id of record.relationships?.[key] || []) {
          const related = this.byId(id);
          if (!related) throw registryError(`Record '${record.id}' references missing ${key} record '${id}'.`);
          if (related.type !== expectedType) {
            throw registryError(
              `Record '${record.id}' relationship '${key}' expects '${expectedType}', received '${related.type}' from '${id}'.`,
            );
          }
        }
      }

      const resolver = this.#externalResolvers.rawnodeRecords;
      for (const id of record.relationships?.rawnodeRecords || []) {
        if (typeof resolver !== 'function' || !resolver(id)) {
          throw registryError(`Record '${record.id}' references missing RawNode record '${id}'.`);
        }
      }
    }
  }

  #buildIncomingIndex() {
    for (const record of this.#records) this.#incoming.set(record.id, []);

    for (const source of this.#records) {
      for (const key of Object.keys(INSTITUTIONAL_RELATIONSHIP_TYPES)) {
        for (const targetId of source.relationships?.[key] || []) {
          this.#incoming.get(targetId).push(deepFreeze({
            relationship: key,
            source,
          }));
        }
      }
    }

    for (const [id, entries] of this.#incoming) {
      entries.sort((left, right) => (
        String(left.source.type).localeCompare(String(right.source.type))
        || String(left.source.title).localeCompare(String(right.source.title))
      ));
      this.#incoming.set(id, Object.freeze(entries));
    }
  }

  #buildSummary() {
    const counts = Object.fromEntries(
      INSTITUTIONAL_RECORD_TYPES.map((type) => [type, this.#byType.get(type).length]),
    );
    const publicationRecords = this.#byType.get('publication');
    const productionRecords = this.#byType.get('production-validation');
    const evidenceRecords = this.#byType.get('evidence');

    return {
      schemaVersion: 1,
      totalRecords: this.#records.length,
      revisionCount: this.#revisions.length,
      counts,
      typeLabels: INSTITUTIONAL_RECORD_TYPE_LABELS,
      publicProjectCount: this.#byType.get('research-project').filter((record) => record.visibility === 'public').length,
      publicationCandidateCount: publicationRecords.filter((record) => record.status === 'publication-candidate').length,
      approvedPublicationCount: publicationRecords.filter((record) => record.status === 'published').length,
      productionValidatedCount: productionRecords.filter((record) => record.data.productionValidated === true).length,
      developmentValidationCount: productionRecords.filter((record) => record.data.productionValidated !== true).length,
      integrityVerifiedEvidenceCount: evidenceRecords.filter((record) => record.data.integrityVerified === true).length,
      rawnodeRelationshipCount: this.#records.reduce(
        (count, record) => count + (record.relationships?.rawnodeRecords?.length || 0),
        0,
      ),
    };
  }
}

function resolveRecord(registry, recordOrId) {
  return typeof recordOrId === 'string' ? registry.byId(recordOrId) : recordOrId || null;
}

function normalizeLookup(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
}

function normalizePath(value) {
  const path = String(value ?? '').trim().split(/[?#]/, 1)[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : '/';
}

function revisionPath(recordType, revisionId) {
  return recordType === 'publication'
    ? `/publications/revisions/${revisionId}`
    : `/research/revisions/${revisionId}`;
}

function registryError(message) {
  const error = new Error(message);
  error.name = 'InstitutionalRecordRegistryError';
  error.code = 'FPL_INSTITUTIONAL_RECORD_REGISTRY_INVALID';
  return error;
}

export default InstitutionalRecordRegistry;
