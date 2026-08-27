'use strict';

import RAWNODE_RECORD_REGISTRY from '#app/Technologies/RawNode/Records/RawNodeRecordRegistry.js';
import InstitutionalRecordRegistry from './InstitutionalRecordRegistry.js';
import SDSPA_REPRESENTATION_ALIGNMENT_RESEARCH_RECORDS from '#app/Research/Records/SdspaRepresentationAlignmentResearchRecords.js';
import SDSPA_REPRESENTATION_ALIGNMENT_ARTIFACTS from '#app/Research/Records/SdspaRepresentationAlignmentArtifacts.js';
import SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATIONS from '#app/Publications/Records/SdspaRepresentationAlignmentPublication.js';
import { deepFreeze } from './RecordAuthority.js';

const RECORDS = Object.freeze([
  ...SDSPA_REPRESENTATION_ALIGNMENT_RESEARCH_RECORDS,
  ...SDSPA_REPRESENTATION_ALIGNMENT_ARTIFACTS,
  ...SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATIONS,
]);

export const FPL_KNOWLEDGE_REGISTRY = new InstitutionalRecordRegistry(RECORDS, {
  externalResolvers: {
    rawnodeRecords: (id) => RAWNODE_RECORD_REGISTRY.byId(id),
  },
});

export const FPL_KNOWLEDGE_SUMMARY = FPL_KNOWLEDGE_REGISTRY.snapshot();

export const FPL_FEATURED_RESEARCH_LINEAGE = deepFreeze({
  project: FPL_KNOWLEDGE_REGISTRY.byId('fpl-rp-2026-001'),
  question: FPL_KNOWLEDGE_REGISTRY.byId('fpl-rq-2026-001'),
  investigation: FPL_KNOWLEDGE_REGISTRY.byId('fpl-ri-2026-001'),
  evidence: FPL_KNOWLEDGE_REGISTRY.all('evidence'),
  finding: FPL_KNOWLEDGE_REGISTRY.byId('fpl-fd-2026-001'),
  productionValidation: FPL_KNOWLEDGE_REGISTRY.byId('fpl-pv-2026-001'),
  publication: FPL_KNOWLEDGE_REGISTRY.byId('fpl-tr-2026-001'),
  artifacts: FPL_KNOWLEDGE_REGISTRY.all('artifact'),
});

if (FPL_KNOWLEDGE_SUMMARY.totalRecords !== 17) {
  throw new Error(
    `First Principle Lab knowledge-record contract expected 17 records, received ${FPL_KNOWLEDGE_SUMMARY.totalRecords}.`,
  );
}

export default FPL_KNOWLEDGE_REGISTRY;
