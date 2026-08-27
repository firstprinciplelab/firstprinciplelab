'use strict';

import RAWNODE_PUBLIC_CATALOGUE from '../RawNodePublicCatalogue.js';
import { record, revision } from './RawNodeRecordTypes.js';
import { rawNodePrimitiveRelationship } from './RawNodeSourceRelationships.js';

const RECORDED_AT = '2026-08-27';
const MATURITY_GAP = 'rn-gap-primitive-maturity-ledger';
const RELEASE_GAP = 'rn-gap-release-lineage';
const RELATIONSHIP_GAP = 'rn-gap-source-documentation-reconciliation';
const COUNT_DECISION = 'rn-decision-canonical-primitive-count';
const EVIDENCE_DECISION = 'rn-decision-evidence-before-claims';
const HTTP_BENCHMARK = 'rn-benchmark-http-native-harness-v1';
const FPL_VALIDATION = 'rn-production-fpl-public-web-dev-2026-08';

export const RAWNODE_PRIMITIVE_RECORDS = Object.freeze(
  RAWNODE_PUBLIC_CATALOGUE.families.flatMap((family) => (
    family.modules.map((module) => createPrimitiveRecord(family, module))
  )),
);

function createPrimitiveRecord(family, module) {
  const relation = rawNodePrimitiveRelationship(module);
  const id = `rn-primitive-${module.slug}`;
  const sameFamily = family.modules
    .filter((candidate) => candidate.slug !== module.slug)
    .map((candidate) => `rn-primitive-${candidate.slug}`);

  const benchmarkIds = ['http', 'http-server', 'test'].includes(module.slug)
    ? [HTTP_BENCHMARK]
    : [];

  const productionValidationIds = ['foundation', 'http', 'view'].includes(module.slug)
    ? [FPL_VALIDATION]
    : [];

  const capabilityAreas = RAWNODE_PUBLIC_CATALOGUE.capabilityAreas
    .filter((area) => relation.capabilityAreaIds.includes(area.id))
    .map((area) => ({ id: area.id, label: area.label, statement: area.statement }));

  return record({
    id,
    type: 'primitive',
    slug: module.slug,
    aliases: module.aliases,
    title: `${module.label} — RawNode primitive record`,
    summary: module.description,
    status: 'catalogued',
    canonicalPath: `/technologies/rawnode/primitives/${module.slug}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'SOURCE-DERIVED',
      owner: 'First Principle Lab',
      reviewStatus: 'identity-verified',
      reviewedAt: RECORDED_AT,
      sources: [
        'config/docs/menus/primitives/catalog.js',
        relation.documentation.authority,
        relation.source.authority,
      ],
    },
    relationships: {
      primitives: sameFamily,
      benchmarks: benchmarkIds,
      productionValidations: productionValidationIds,
      capabilityGaps: [MATURITY_GAP, RELEASE_GAP, RELATIONSHIP_GAP],
      governanceDecisions: [COUNT_DECISION, EVIDENCE_DECISION],
    },
    revisions: [revision({
      id: `rn-revision-primitive-${module.slug}-r1`,
      number: 1,
      recordedAt: RECORDED_AT,
      summary: 'Initial source-backed public primitive record projected from the canonical RawNode catalogue.',
      authorityClassification: 'SOURCE-DERIVED',
      changedFields: [
        'identity',
        'family',
        'package relationship',
        'documentation relationship',
        'source relationship',
        'public maturity boundary',
      ],
    })],
    data: {
      primitiveId: module.id,
      label: module.label,
      packageName: module.packageName,
      family: {
        id: family.id,
        slug: family.slug,
        label: family.label,
        description: family.description,
      },
      badge: module.badge,
      badgeTone: module.badgeTone,
      keywords: module.keywords,
      publicApi: {
        status: 'catalogued-not-fully-reconciled',
        statement: 'Package identity is canonical. Complete public API stability requires source, types, documentation, compatibility, and release reconciliation.',
      },
      maturity: {
        status: 'unclassified',
        label: 'Not yet classified',
        statement: 'Source presence does not imply Stable or Production Validated maturity.',
      },
      dependencies: {
        status: 'unreconciled',
        items: [],
        statement: 'No dependency graph is inferred from family membership or package naming.',
      },
      package: relation.package,
      documentation: relation.documentation,
      source: relation.source,
      capabilityAreas,
    },
  });
}

export default RAWNODE_PRIMITIVE_RECORDS;
