'use strict';

export const INSTITUTIONAL_AUTHORITY_CLASSIFICATIONS = Object.freeze([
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

export function normalizeAuthority(input = {}, context = 'record') {
  const classification = requiredString(
    input.classification || 'SOURCE-DERIVED',
    `${context}.authority.classification`,
  ).toUpperCase();

  if (!INSTITUTIONAL_AUTHORITY_CLASSIFICATIONS.includes(classification)) {
    throw new TypeError(
      `${context}.authority.classification must be one of ${INSTITUTIONAL_AUTHORITY_CLASSIFICATIONS.join(', ')}.`,
    );
  }

  return deepFreeze({
    classification,
    owner: requiredString(input.owner || 'First Principle Lab', `${context}.authority.owner`),
    reviewStatus: requiredString(input.reviewStatus || 'recorded', `${context}.authority.reviewStatus`),
    reviewedAt: input.reviewedAt ? isoDate(input.reviewedAt, `${context}.authority.reviewedAt`) : null,
    approver: nullableString(input.approver),
    approvalReference: nullableString(input.approvalReference),
    sources: uniqueStrings(input.sources),
    notes: uniqueStrings(input.notes),
  });
}

export function normalizeClassification(value, label = 'authority classification') {
  const classification = requiredString(value, label).toUpperCase();
  if (!INSTITUTIONAL_AUTHORITY_CLASSIFICATIONS.includes(classification)) {
    throw new TypeError(`${label} must be one of ${INSTITUTIONAL_AUTHORITY_CLASSIFICATIONS.join(', ')}.`);
  }
  return classification;
}

export function requiredString(value, label) {
  const normalized = String(value ?? '').trim();
  if (!normalized) throw new TypeError(`${label} is required.`);
  return normalized;
}

export function nullableString(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized || null;
}

export function uniqueStrings(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(list.map(String).map((item) => item.trim()).filter(Boolean))]);
}

export function isoDate(value, label) {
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

export default normalizeAuthority;
