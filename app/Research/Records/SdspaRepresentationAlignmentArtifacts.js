'use strict';

import { createInstitutionalRecord } from '#app/Knowledge/Records/InstitutionalRecord.js';
import { createInstitutionalRevision } from '#app/Knowledge/Records/RecordRevision.js';

const RECORDED_AT = '2026-08-27';
const PROJECT_ID = 'fpl-rp-2026-001';
const STORAGE_ROOT = 'storage/research/evidence/fpl-rp-2026-001';

export const SDSPA_REPRESENTATION_ALIGNMENT_ARTIFACTS = Object.freeze([
  artifact({
    id: 'fpl-art-2026-001',
    slug: 'sdspa-navigation-response-envelope',
    title: 'Captured SDSPA protocol-v3 navigation envelope',
    summary: 'The exact response body that was visibly rendered during the failing Research navigation.',
    filename: 'fpl-art-2026-001-sdspa-navigation-envelope.json',
    contentType: 'application/json',
    bytes: 11_988,
    sha256: '06a224b7cebf0df4916ae926789b41ec16fbc52db5ca866a647899e1906eeed7',
    evidence: ['fpl-ev-2026-001'],
    authorityClassification: 'VERIFIED',
    source: 'Owner-supplied captured response body',
  }),
  artifact({
    id: 'fpl-art-2026-002',
    slug: 'sdspa-protocol-alignment-v0-2-4-package',
    title: 'SDSPA protocol alignment v0.2.4 implementation package',
    summary: 'The atomic implementation package that aligned HTTP representation ownership, the protocol-v3 browser runtime, and fragment navigation.',
    filename: 'fpl-art-2026-002-protocol-alignment-v0.2.4.zip',
    contentType: 'application/zip',
    bytes: 94_879,
    sha256: '92518d2d473ca02c1549519c5266106222fa21bb76ca7e7d9743c4f524c208c0',
    evidence: ['fpl-ev-2026-004'],
    authorityClassification: 'VERIFIED',
    source: 'First Principle Lab implementation package',
  }),
  artifact({
    id: 'fpl-art-2026-003',
    slug: 'sdspa-protocol-runtime-verifier',
    title: 'SDSPA protocol runtime verification program',
    summary: 'The executable verification program supplied with the protocol-alignment package.',
    filename: 'fpl-art-2026-003-verify-runtime.mjs',
    contentType: 'text/javascript',
    bytes: 2_959,
    sha256: 'bdad70f354cc31c550f7d9568aea66ad740b4bf4c54a71fe8bccfd729c2f25ec',
    evidence: ['fpl-ev-2026-005'],
    authorityClassification: 'VERIFIED',
    source: 'First Principle Lab verification package',
  }),
  artifact({
    id: 'fpl-art-2026-004',
    slug: 'sdspa-protocol-alignment-manifest',
    title: 'SDSPA protocol alignment manifest',
    summary: 'The package manifest that identifies the implementation scope and the SHA-256 identity of every payload file.',
    filename: 'fpl-art-2026-004-protocol-alignment-manifest.json',
    contentType: 'application/json',
    bytes: 9_963,
    sha256: 'e0813dfb19b2bce9c8e13e265ea6ffbf118a8793b172d681ee9a3cadf03a33f9',
    evidence: ['fpl-ev-2026-004', 'fpl-ev-2026-005'],
    authorityClassification: 'VERIFIED',
    source: 'First Principle Lab implementation package',
  }),
  artifact({
    id: 'fpl-art-2026-005',
    slug: 'sdspa-protocol-alignment-sha256-inventory',
    title: 'SDSPA protocol alignment SHA-256 inventory',
    summary: 'The integrity inventory covering the protocol-alignment implementation package.',
    filename: 'fpl-art-2026-005-protocol-alignment-SHA256SUMS.txt',
    contentType: 'text/plain',
    bytes: 6_146,
    sha256: '41dff2bd37e83cb85849f6b9a8057d1587e27deb834e171c8cfd066cd49d4ee7',
    evidence: ['fpl-ev-2026-005'],
    authorityClassification: 'VERIFIED',
    source: 'First Principle Lab implementation package',
  }),
]);

function artifact(input) {
  return createInstitutionalRecord({
    id: input.id,
    type: 'artifact',
    slug: input.slug,
    aliases: [input.filename],
    title: input.title,
    summary: input.summary,
    status: 'integrity-verified',
    canonicalPath: `/artifacts/${input.id}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: input.authorityClassification,
      owner: 'First Principle Lab',
      reviewStatus: 'integrity-verified-public-metadata',
      reviewedAt: RECORDED_AT,
      sources: [input.source],
    },
    relationships: {
      projects: [PROJECT_ID],
      evidence: input.evidence,
      rawnodeRecords: [
        'rn-decision-sdspa-navigation-authority',
      ],
    },
    revisions: [createInstitutionalRevision({
      id: `fpl-revision-${input.id}-r1`,
      number: 1,
      recordedAt: RECORDED_AT,
      summary: 'Recorded the artifact identity, retention path, byte count, content type, and SHA-256 integrity value.',
      authorityClassification: input.authorityClassification,
      changedFields: ['identity', 'storage relationship', 'content type', 'byte count', 'sha256', 'visibility boundary'],
    })],
    data: {
      filename: input.filename,
      storagePath: `${STORAGE_ROOT}/${input.filename}`,
      contentType: input.contentType,
      bytes: input.bytes,
      sha256: input.sha256,
      hashAlgorithm: 'sha256',
      integrityVerified: true,
      availability: 'retained-application-storage-metadata-public',
      publicDownloadEnabled: false,
      confidentiality: 'PUBLIC',
      sanitizationStatus: 'reviewed-no-secret-claim',
      retention: 'preserve with the research lineage and future superseding revisions',
    },
  });
}

export default SDSPA_REPRESENTATION_ALIGNMENT_ARTIFACTS;
