'use strict';

import RequirementEvaluator from '#app/Workflow/Runtime/RequirementEvaluator.js';

const RESEARCH_REVIEWS = Object.freeze([
  'research-methodology',
  'research-evidence',
  'research-technical',
  'research-confidentiality',
]);

export class ResearchRequirementEvaluator extends RequirementEvaluator {
  check(requirement, context = {}) {
    const { subject, snapshot, instance } = context;

    if (requirement === 'research.question.present') {
      return outcome(Boolean(subject?.questionId && subject?.question), 'A research question is required.');
    }
    if (requirement === 'research.investigation.present') {
      return outcome(Boolean(subject?.investigationId), 'An investigation record is required.');
    }
    if (requirement === 'research.evidence.present') {
      return outcome(Number(subject?.evidenceCount || 0) > 0, 'At least one evidence record is required.');
    }
    if (requirement === 'research.methodology.documented') {
      return outcome(Array.isArray(subject?.methodology) && subject.methodology.length > 0, 'Research methodology must be documented.');
    }
    if (requirement === 'research.analysis.documented') {
      return outcome(Array.isArray(subject?.supportedClaims) && subject.supportedClaims.length > 0, 'Analysis and supported claims must be documented.');
    }
    if (requirement === 'research.finding.proposed') {
      return outcome(Boolean(String(subject?.findingStatement || '').trim()), 'A proposed finding statement is required.');
    }
    if (requirement === 'research.limitations.documented') {
      return outcome(Array.isArray(subject?.limitations) && subject.limitations.length > 0, 'Finding limitations must be documented.');
    }
    if (requirement === 'reviews.research-all.approved') {
      return outcome(
        RESEARCH_REVIEWS.every((stage) => approvedReview(snapshot, stage)),
        'All required research reviews must be approved.',
      );
    }
    if (requirement === 'decision.research-public-disclosure.approved') {
      return outcome(
        (snapshot?.decisions || []).some((entry) => (
          String(entry.kind || '').startsWith('finding-outcome:')
          && entry.outcome === 'approved'
          && entry.subjectRevision === instance?.subjectRevision
        )),
        'Research disclosure and finding outcome have not been approved for this revision.',
      );
    }

    return super.check(requirement, context);
  }
}

function approvedReview(snapshot, stage) {
  return (snapshot?.reviews || []).some((entry) => (
    entry.stage === stage && entry.outcome === 'approved'
  ));
}

function outcome(ok, message) {
  return Object.freeze({ ok: Boolean(ok), message: ok ? null : message });
}

export default ResearchRequirementEvaluator;
