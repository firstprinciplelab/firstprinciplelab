'use strict';

import RequirementEvaluator from '#app/Workflow/Runtime/RequirementEvaluator.js';

export const REQUIRED_RELEASE_REVIEWS = Object.freeze([
  'release-scope',
  'release-compatibility',
  'release-security',
  'release-correctness',
  'release-benchmark-methodology',
  'release-benchmark-results',
  'release-production-validation',
  'release-rollback',
]);

export class RawNodeReleaseRequirementEvaluator extends RequirementEvaluator {
  check(requirement, context = {}) {
    const { subject, snapshot, instance } = context;

    const simple = {
      'release.source-revision.frozen': [Boolean(subject?.sourceRevisionFrozen), 'A frozen source revision is required.'],
      'release.scope.reconciled': [subject?.scopeStatus === 'reconciled', 'Included and excluded release scope must be reconciled.'],
      'release.limitations.documented': [Array.isArray(subject?.limitations) && subject.limitations.length > 0, 'Known limitations must be documented.'],
      'release.compatibility.documented': [subject?.compatibilityDocumented === true, 'Compatibility profiles and supported boundaries must be documented.'],
      'release.migration.documented': [subject?.migrationDocumented === true, 'Migration or explicit no-migration requirements must be documented.'],
      'release.security.evidence.present': [Number(subject?.securityEvidenceIds?.length || 0) > 0, 'Approved security evidence is required.'],
      'release.correctness.evidence.present': [Number(subject?.correctnessEvidenceIds?.length || 0) > 0, 'Correctness and regression evidence is required.'],
      'benchmark.methodology.present': [Number(subject?.benchmarkMethodologyIds?.length || 0) > 0, 'A reviewed benchmark methodology is required.'],
      'benchmark.results.present': [Number(subject?.benchmarkResultIds?.length || 0) > 0, 'Benchmark raw outputs and reviewed results are required.'],
      'benchmark.environment.scoped': [subject?.benchmarkEnvironmentScoped === true, 'Benchmark hardware, software, versions, and methodology must be scoped.'],
      'production.validation.approved': [Number(subject?.approvedProductionValidationIds?.length || 0) > 0, 'Approved production-validation evidence is required.'],
      'production.validation.environment.scoped': [subject?.productionEnvironmentScoped === true, 'Production validation must identify capability, version, environment, workload, and limitations.'],
      'release.rollback.documented': [subject?.rollbackDocumented === true, 'A tested or explicitly approved rollback contract is required.'],
      'release.approval.ready': [subject?.approvalReady === true, 'The release candidate has unresolved authority or evidence gaps.'],
      'release.observation.plan.present': [Array.isArray(subject?.observationPlan) && subject.observationPlan.length > 0, 'A post-release observation plan is required.'],
      'release.observation.evidence.present': [Array.isArray(subject?.observationEvidence) && subject.observationEvidence.length > 0, 'Post-release observation evidence is required.'],
      'release.superseding-release.present': [Boolean(subject?.supersedingReleaseId), 'A superseding release identity is required.'],
    };

    if (simple[requirement]) return outcome(simple[requirement][0], simple[requirement][1]);

    if (requirement === 'reviews.release-all.approved') {
      return outcome(
        REQUIRED_RELEASE_REVIEWS.every((stage) => approvedReview(snapshot, stage, instance)),
        'All release evidence reviews must be approved for this revision.',
      );
    }

    if (requirement === 'approval.rawnode-release.approved') {
      return outcome(
        (snapshot?.approvals || []).some((entry) => (
          entry.kind === 'rawnode-release'
          && entry.outcome === 'approved'
          && entry.subjectRevision === instance?.subjectRevision
        )),
        'The RawNode release has not been approved for this revision.',
      );
    }

    return super.check(requirement, context);
  }
}

function approvedReview(snapshot, stage, instance) {
  return (snapshot?.reviews || []).some((entry) => (
    entry.stage === stage
    && entry.outcome === 'approved'
    && (!instance?.subjectRevision || entry.subjectRevision === instance.subjectRevision)
  ));
}

function outcome(ok, message) {
  return Object.freeze({ ok: Boolean(ok), message: ok ? null : message });
}

export default RawNodeReleaseRequirementEvaluator;
