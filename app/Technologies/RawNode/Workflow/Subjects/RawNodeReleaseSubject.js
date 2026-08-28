'use strict';

import RAWNODE_RECORD_REGISTRY from '#app/Technologies/RawNode/Records/RawNodeRecordRegistry.js';
import { deepFreeze, sha256, stableStringify } from '#app/Workflow/Support/canonical.js';
import { WorkflowNotFoundError } from '#app/Workflow/Errors/WorkflowErrors.js';

export const DEFAULT_RAWNODE_RELEASE_ID = 'rn-release-1.0.0-source-candidate';

export function resolveRawNodeReleaseSubject(
  value = DEFAULT_RAWNODE_RELEASE_ID,
  options = {},
) {
  const registry = options.registry || RAWNODE_RECORD_REGISTRY;
  const release = registry.find('release', value) || registry.byId(String(value));
  if (!release || release.type !== 'release') {
    throw new WorkflowNotFoundError(`RawNode release '${value}' was not found.`);
  }

  const related = registry.related(release);
  const benchmarks = related.benchmarks || [];
  const productionValidations = related.productionValidations || [];
  const benchmarkMethodologies = benchmarks.filter((entry) => (
    entry.data?.evidenceClass === 'benchmark-methodology'
  ));
  const benchmarkResults = benchmarks.filter((entry) => (
    entry.data?.resultStatus === 'approved-public-result'
  ));
  const approvedProductionValidations = productionValidations.filter((entry) => (
    entry.data?.productionValidated === true
    && ['VERIFIED', 'SOURCE-DERIVED'].includes(entry.authority?.classification)
  ));
  const revision = release.revisions?.at(-1) || null;
  const sourceRevision = release.data?.sourceRevision || null;
  const scopeStatus = release.data?.scope?.status || 'unknown';
  const compatibilityStatus = release.data?.compatibility?.status || 'unknown';
  const migrationRequired = release.data?.compatibility?.migrationRequired;
  const rollbackStatus = release.data?.rollback?.status || 'unknown';
  const limitations = [...(release.data?.limitations || [])];

  const subject = {
    type: 'rawnode-release',
    id: release.id,
    version: release.data?.version || release.slug,
    revisionId: revision?.id || `revision:${release.id}`,
    title: release.title,
    summary: release.summary,
    canonicalPath: release.canonicalPath,
    maintainerId: options.maintainerId || 'ericson-weah',

    releaseRecord: release,
    benchmarkRecords: benchmarks,
    productionValidationRecords: productionValidations,
    capabilityGapRecords: related.capabilityGaps || [],
    governanceDecisionRecords: related.governanceDecisions || [],

    sourceRevision,
    sourceRevisionFrozen: Boolean(sourceRevision),
    buildIdentity: release.data?.buildIdentity || null,
    scopeStatus: scopeStatus === 'reconciled' ? 'reconciled' : scopeStatus,
    includedScope: [...(release.data?.scope?.included || [])],
    excludedScope: [...(release.data?.scope?.excluded || [])],
    compatibilityDocumented: ['documented', 'reconciled', 'approved'].includes(compatibilityStatus),
    compatibilityStatus,
    compatibilityProfiles: [...(release.data?.compatibility?.profiles || [])],
    migrationDocumented: migrationRequired === false || release.data?.compatibility?.migrationPlan != null,
    migrationRequired: migrationRequired ?? null,

    securityEvidenceIds: [...(release.data?.evidence?.security || [])],
    correctnessEvidenceIds: [...(release.data?.evidence?.correctness || [])],
    benchmarkMethodologyIds: benchmarkMethodologies.map((entry) => entry.id),
    benchmarkResultIds: benchmarkResults.map((entry) => entry.id),
    benchmarkEnvironmentScoped: benchmarkResults.length > 0 && benchmarkResults.every(hasScopedBenchmarkEnvironment),
    productionValidationIds: productionValidations.map((entry) => entry.id),
    approvedProductionValidationIds: approvedProductionValidations.map((entry) => entry.id),
    productionEnvironmentScoped: approvedProductionValidations.length > 0
      && approvedProductionValidations.every(hasScopedProductionEnvironment),

    rollbackStatus,
    rollbackDocumented: ['documented', 'approved', 'tested'].includes(rollbackStatus),
    rollbackProcedure: release.data?.rollback?.procedure || null,
    limitations,
    approvalReady: false,
    observationPlan: [...(release.data?.observation?.plan || [])],
    observationEvidence: [...(release.data?.observation?.evidence || [])],
    supersedingReleaseId: release.data?.supersedingReleaseId || null,
  };

  subject.approvalReady = Boolean(
    subject.sourceRevisionFrozen
    && subject.scopeStatus === 'reconciled'
    && subject.compatibilityDocumented
    && subject.migrationDocumented
    && subject.securityEvidenceIds.length
    && subject.correctnessEvidenceIds.length
    && subject.benchmarkMethodologyIds.length
    && subject.benchmarkResultIds.length
    && subject.benchmarkEnvironmentScoped
    && subject.approvedProductionValidationIds.length
    && subject.productionEnvironmentScoped
    && subject.rollbackDocumented
    && subject.limitations.length
  );

  const fingerprintInput = {
    id: subject.id,
    version: subject.version,
    revisionId: subject.revisionId,
    sourceRevision: subject.sourceRevision,
    buildIdentity: subject.buildIdentity,
    scopeStatus: subject.scopeStatus,
    includedScope: subject.includedScope,
    excludedScope: subject.excludedScope,
    compatibilityStatus: subject.compatibilityStatus,
    compatibilityProfiles: subject.compatibilityProfiles,
    migrationRequired: subject.migrationRequired,
    securityEvidenceIds: subject.securityEvidenceIds,
    correctnessEvidenceIds: subject.correctnessEvidenceIds,
    benchmarkMethodologyIds: subject.benchmarkMethodologyIds,
    benchmarkResultIds: subject.benchmarkResultIds,
    approvedProductionValidationIds: subject.approvedProductionValidationIds,
    rollbackStatus: subject.rollbackStatus,
    limitations: subject.limitations,
  };

  subject.fingerprint = sha256(stableStringify(fingerprintInput));
  return deepFreeze(subject);
}

function hasScopedBenchmarkEnvironment(record) {
  const environment = record?.data?.environment;
  return Array.isArray(environment)
    ? environment.length >= 4
    : Boolean(environment && typeof environment === 'object');
}

function hasScopedProductionEnvironment(record) {
  return Boolean(
    record?.data?.environment
    && record?.data?.systemClass
    && Array.isArray(record?.data?.workload)
    && record.data.workload.length
    && Array.isArray(record?.data?.limitations)
    && record.data.limitations.length,
  );
}

export default resolveRawNodeReleaseSubject;
