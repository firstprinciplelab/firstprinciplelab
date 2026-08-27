'use strict';

import {
  deepFreeze,
  isoDate,
  nullableString,
  normalizeAuthority,
  requiredString,
  uniqueStrings,
} from './RecordAuthority.js';
import { createInstitutionalRevision } from './RecordRevision.js';
import { normalizeInstitutionalRelationships } from './RecordRelationship.js';

export const INSTITUTIONAL_RECORD_TYPES = Object.freeze([
  'research-project',
  'research-question',
  'investigation',
  'evidence',
  'finding',
  'production-validation',
  'publication',
  'artifact',
]);

export const INSTITUTIONAL_RECORD_TYPE_LABELS = Object.freeze({
  'research-project': 'Research project',
  'research-question': 'Research question',
  investigation: 'Investigation',
  evidence: 'Evidence record',
  finding: 'Finding',
  'production-validation': 'Production-validation record',
  publication: 'Technical publication',
  artifact: 'Evidence artifact',
  revision: 'Revision',
});

const ROOTS_BY_TYPE = Object.freeze({
  'research-project': ['/research/projects/'],
  'research-question': ['/research/questions/'],
  investigation: ['/research/investigations/'],
  evidence: ['/research/evidence/'],
  finding: ['/research/findings/'],
  'production-validation': ['/research/production-validation/'],
  publication: ['/publications/'],
  artifact: ['/artifacts/'],
});

export function createInstitutionalRecord(input = {}) {
  const id = requiredString(input.id, 'record.id');
  const type = requiredString(input.type, `record '${id}'.type`);

  if (!INSTITUTIONAL_RECORD_TYPES.includes(type)) {
    throw new TypeError(`Unsupported institutional record type '${type}' for '${id}'.`);
  }

  const canonicalPath = requiredString(input.canonicalPath, `record '${id}'.canonicalPath`);
  const allowedRoots = ROOTS_BY_TYPE[type] || [];
  if (!allowedRoots.some((root) => canonicalPath.startsWith(root))) {
    throw new TypeError(
      `Record '${id}' canonicalPath must begin with one of: ${allowedRoots.join(', ')}.`,
    );
  }

  const revisions = (input.revisions || []).map((revision, index) => (
    createInstitutionalRevision(revision, `record '${id}'.revisions[${index}]`)
  ));
  if (!revisions.length) throw new TypeError(`Record '${id}' requires at least one revision.`);

  return deepFreeze({
    schemaVersion: 1,
    id,
    type,
    slug: requiredString(input.slug, `record '${id}'.slug`),
    aliases: uniqueStrings(input.aliases),
    title: requiredString(input.title, `record '${id}'.title`),
    summary: requiredString(input.summary, `record '${id}'.summary`),
    status: requiredString(input.status, `record '${id}'.status`),
    visibility: requiredString(input.visibility || 'public', `record '${id}'.visibility`),
    canonicalPath,
    createdAt: isoDate(input.createdAt, `record '${id}'.createdAt`),
    updatedAt: isoDate(input.updatedAt || input.createdAt, `record '${id}'.updatedAt`),
    authority: normalizeAuthority(input.authority, `record '${id}'`),
    relationships: normalizeInstitutionalRelationships(input.relationships),
    revisions: Object.freeze(revisions),
    data: deepFreeze({ ...(input.data || {}) }),
    supersedes: nullableString(input.supersedes),
    supersededBy: nullableString(input.supersededBy),
  });
}

export function institutionalRecordTypeLabel(type) {
  return INSTITUTIONAL_RECORD_TYPE_LABELS[type] || String(type || 'Record');
}

export default createInstitutionalRecord;
