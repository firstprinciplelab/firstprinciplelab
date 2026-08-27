'use strict';

export const RAWNODE_RECORD_TYPES = Object.freeze([
  'primitive',
  'release',
  'benchmark',
  'production-validation',
  'capability-gap',
  'governance-decision',
]);

export const RAWNODE_RECORD_TYPE_LABELS = Object.freeze({
  primitive: 'Primitive module',
  release: 'Release',
  benchmark: 'Benchmark evidence',
  'production-validation': 'Production-validation record',
  'capability-gap': 'Capability gap',
  'governance-decision': 'Governance decision',
  revision: 'Revision',
});

export const RAWNODE_AUTHORITY_CLASSIFICATIONS = Object.freeze([
  'OWNER-DECIDED',
  'VERIFIED',
  'SOURCE-DERIVED',
  'CALCULATED',
  'INFERRED',
  'ASSUMED',
  'PROPOSED',
  'PLANNED',
  'UNKNOWN',
]);

export const RAWNODE_OWNERSHIP_DECISIONS = Object.freeze([
  'YES',
  'NOT YET',
  'SHOULD NOT',
]);

export function revision(input = {}) {
  const id = requiredString(input.id, 'revision.id');
  const number = Number(input.number);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new TypeError(`Revision '${id}' requires a positive integer number.`);
  }

  return deepFreeze({
    id,
    number,
    status: String(input.status || 'current'),
    recordedAt: requiredDate(input.recordedAt, `revision '${id}' recordedAt`),
    summary: requiredString(input.summary, `revision '${id}' summary`),
    authorityClassification: normalizeClassification(
      input.authorityClassification || 'SOURCE-DERIVED',
      `revision '${id}' authorityClassification`,
    ),
    sourceRevision: nullableString(input.sourceRevision),
    changedFields: uniqueStrings(input.changedFields),
    supersedes: nullableString(input.supersedes),
  });
}

export function record(input = {}) {
  const id = requiredString(input.id, 'record.id');
  const type = requiredString(input.type, `record '${id}' type`);
  if (!RAWNODE_RECORD_TYPES.includes(type)) {
    throw new TypeError(`Unsupported RawNode record type '${type}' for '${id}'.`);
  }

  const authority = input.authority || {};
  const canonicalPath = requiredString(input.canonicalPath, `record '${id}' canonicalPath`);
  if (!canonicalPath.startsWith('/technologies/rawnode/')) {
    throw new TypeError(`Record '${id}' canonicalPath must remain inside /technologies/rawnode/.`);
  }

  const revisions = (input.revisions || []).map((entry) => revision(entry));
  if (!revisions.length) throw new TypeError(`Record '${id}' requires at least one revision.`);

  return deepFreeze({
    schemaVersion: 1,
    id,
    type,
    slug: requiredString(input.slug, `record '${id}' slug`),
    aliases: uniqueStrings(input.aliases),
    title: requiredString(input.title, `record '${id}' title`),
    summary: requiredString(input.summary, `record '${id}' summary`),
    status: requiredString(input.status, `record '${id}' status`),
    visibility: String(input.visibility || 'public'),
    canonicalPath,
    createdAt: requiredDate(input.createdAt, `record '${id}' createdAt`),
    updatedAt: requiredDate(input.updatedAt || input.createdAt, `record '${id}' updatedAt`),
    authority: deepFreeze({
      classification: normalizeClassification(
        authority.classification || 'SOURCE-DERIVED',
        `record '${id}' authority.classification`,
      ),
      owner: requiredString(authority.owner || 'First Principle Lab', `record '${id}' authority.owner`),
      reviewStatus: String(authority.reviewStatus || 'recorded'),
      sources: uniqueStrings(authority.sources),
      reviewedAt: authority.reviewedAt ? requiredDate(authority.reviewedAt, `record '${id}' authority.reviewedAt`) : null,
    }),
    relationships: normalizeRelationships(input.relationships),
    revisions: Object.freeze(revisions),
    data: deepFreeze({ ...(input.data || {}) }),
  });
}

export function normalizeRelationships(input = {}) {
  return deepFreeze({
    primitives: uniqueStrings(input.primitives),
    releases: uniqueStrings(input.releases),
    benchmarks: uniqueStrings(input.benchmarks),
    productionValidations: uniqueStrings(input.productionValidations),
    capabilityGaps: uniqueStrings(input.capabilityGaps),
    governanceDecisions: uniqueStrings(input.governanceDecisions),
  });
}

export function recordTypeLabel(type) {
  return RAWNODE_RECORD_TYPE_LABELS[type] || String(type || 'Record');
}

export function uniqueStrings(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(list.map(String).map((item) => item.trim()).filter(Boolean))]);
}

function normalizeClassification(value, label) {
  const normalized = requiredString(value, label).toUpperCase();
  if (!RAWNODE_AUTHORITY_CLASSIFICATIONS.includes(normalized)) {
    throw new TypeError(`${label} must be one of ${RAWNODE_AUTHORITY_CLASSIFICATIONS.join(', ')}.`);
  }
  return normalized;
}

function requiredString(value, label) {
  const normalized = String(value ?? '').trim();
  if (!normalized) throw new TypeError(`${label} is required.`);
  return normalized;
}

function nullableString(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized || null;
}

function requiredDate(value, label) {
  const normalized = requiredString(value, label);
  if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(normalized)) {
    throw new TypeError(`${label} must use an ISO date or timestamp.`);
  }
  return normalized;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
