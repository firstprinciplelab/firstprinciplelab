'use strict';

import { record, revision } from './RawNodeRecordTypes.js';

const RECORDED_AT = '2026-08-27';

/**
 * The package manifest declares 1.0.0, but no public release authority record
 * has yet reconciled source revision, scope, compatibility, evidence, rollback,
 * and approval. This source-candidate record preserves that distinction.
 */
export const RAWNODE_RELEASE_RECORDS = Object.freeze([
  record({
    id: 'rn-release-1.0.0-source-candidate',
    type: 'release',
    slug: '1.0.0',
    aliases: ['current-source-candidate'],
    title: 'RawNode 1.0.0 — source candidate',
    summary: 'The current application package declares version 1.0.0. This record does not assert that an authoritative public release has been approved or published.',
    status: 'source-candidate',
    canonicalPath: '/technologies/rawnode/releases/1.0.0',
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'SOURCE-DERIVED',
      owner: 'First Principle Lab',
      reviewStatus: 'release-authority-pending',
      reviewedAt: RECORDED_AT,
      sources: ['package.json', 'config/docs/menus/primitives/catalog.js'],
    },
    relationships: {
      capabilityGaps: ['rn-gap-release-lineage', 'rn-gap-comparative-benchmark-report'],
      governanceDecisions: ['rn-decision-release-authority-gate', 'rn-decision-evidence-before-claims'],
      benchmarks: ['rn-benchmark-http-native-harness-v1'],
      productionValidations: ['rn-production-fpl-public-web-dev-2026-08'],
    },
    revisions: [revision({
      id: 'rn-revision-release-1.0.0-source-candidate-r1',
      number: 1,
      recordedAt: RECORDED_AT,
      summary: 'Recorded package version 1.0.0 as a source candidate while preserving the absence of public release approval.',
      authorityClassification: 'SOURCE-DERIVED',
      changedFields: ['version identity', 'release authority status', 'evidence gaps', 'approval boundary'],
    })],
    data: {
      version: '1.0.0',
      channel: 'unapproved-source-candidate',
      packageManifest: 'package.json',
      sourceRevision: null,
      buildIdentity: null,
      publicationStatus: 'not-authoritatively-published',
      approval: {
        status: 'pending',
        authority: 'First Principle Lab release authority',
        approvedAt: null,
      },
      scope: {
        status: 'partially-reconciled',
        included: [
          'Package manifest version identity',
          'Canonical primitive catalogue containing 37 primitive identities',
        ],
        excluded: [
          'A frozen repository commit or source hash',
          'Per-package version reconciliation',
          'Compatibility and migration guarantees',
          'Approved security and performance evidence',
          'A public rollback contract',
        ],
      },
      compatibility: {
        status: 'unreconciled',
        profiles: [],
        migrationRequired: null,
      },
      evidence: {
        correctness: [],
        security: [],
        performance: ['rn-benchmark-http-native-harness-v1'],
        production: ['rn-production-fpl-public-web-dev-2026-08'],
      },
      rollback: {
        status: 'not-defined',
        procedure: null,
      },
      limitations: [
        'Version metadata alone is not treated as a complete release record.',
        'No public source revision, migration contract, or approval date is asserted.',
        'The development integration record is not universal production validation.',
      ],
    },
  }),
]);

export default RAWNODE_RELEASE_RECORDS;
