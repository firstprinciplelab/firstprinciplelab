'use strict';

import { deepFreeze, uniqueStrings } from './RecordAuthority.js';

export const INSTITUTIONAL_RELATIONSHIP_TYPES = Object.freeze({
  projects: 'research-project',
  questions: 'research-question',
  investigations: 'investigation',
  evidence: 'evidence',
  findings: 'finding',
  productionValidations: 'production-validation',
  publications: 'publication',
  artifacts: 'artifact',
});

export const INSTITUTIONAL_RELATIONSHIP_LABELS = Object.freeze({
  projects: 'Research projects',
  questions: 'Research questions',
  investigations: 'Investigations',
  evidence: 'Evidence',
  findings: 'Findings',
  productionValidations: 'Production validation',
  publications: 'Publications',
  artifacts: 'Artifacts',
  rawnodeRecords: 'RawNode technology records',
});

export function normalizeInstitutionalRelationships(input = {}) {
  const output = {};
  for (const key of Object.keys(INSTITUTIONAL_RELATIONSHIP_TYPES)) {
    output[key] = uniqueStrings(input[key]);
  }
  output.rawnodeRecords = uniqueStrings(input.rawnodeRecords);
  return deepFreeze(output);
}

export function emptyInstitutionalRelationships() {
  return normalizeInstitutionalRelationships({});
}

export function relationshipLabel(key) {
  return INSTITUTIONAL_RELATIONSHIP_LABELS[key] || String(key || 'Related records');
}

export default normalizeInstitutionalRelationships;
