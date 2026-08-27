'use strict';

import {
  deepFreeze,
  isoDate,
  normalizeClassification,
  nullableString,
  requiredString,
  uniqueStrings,
} from './RecordAuthority.js';

export function createInstitutionalRevision(input = {}, context = 'revision') {
  const id = requiredString(input.id, `${context}.id`);
  const number = Number(input.number);

  if (!Number.isSafeInteger(number) || number < 1) {
    throw new TypeError(`${context}.number must be a positive safe integer.`);
  }

  return deepFreeze({
    id,
    number,
    status: requiredString(input.status || 'current', `${context}.status`),
    recordedAt: isoDate(input.recordedAt, `${context}.recordedAt`),
    summary: requiredString(input.summary, `${context}.summary`),
    authorityClassification: normalizeClassification(
      input.authorityClassification || 'SOURCE-DERIVED',
      `${context}.authorityClassification`,
    ),
    changedFields: uniqueStrings(input.changedFields),
    sourceRevision: nullableString(input.sourceRevision),
    supersedes: nullableString(input.supersedes),
    supersededBy: nullableString(input.supersededBy),
  });
}

export default createInstitutionalRevision;
