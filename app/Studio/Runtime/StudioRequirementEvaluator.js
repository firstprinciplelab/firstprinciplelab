'use strict';

const REQUIREMENTS = Object.freeze({
  begin_qualification: ['INQUIRY'],
  qualify: ['INQUIRY'],
  complete_discovery: ['DISCOVERY'],
  approve_requirements: ['REQUIREMENT'],
  approve_architecture: ['ARCHITECTURE_DECISION'],
  approve_risk_review: ['RISK'],
  submit_proposal: ['PROPOSAL'],
  accept_agreement: ['AGREEMENT'],
  submit_for_quality: ['ENGINEERING_NOTE'],
  approve_quality: ['QUALITY_EVIDENCE'],
  client_approve: ['DELIVERABLE', 'CLIENT_REVIEW'],
  approve_production: ['CLIENT_APPROVAL'],
  begin_support: ['DEPLOYMENT'],
  begin_retrospective: ['SUPPORT_CASE'],
  begin_sanitization_review: ['RETROSPECTIVE'],
  create_research_input: ['SANITIZATION_DECISION'],
});

export class StudioRequirementEvaluator {
  constructor(options = {}) {
    this.repository = options.repository || null;
  }

  async evaluate(context = {}) {
    const transitionId = context.transition?.id || context.transitionId;
    const requiredTypes = REQUIREMENTS[transitionId] || [];
    const records = context.records || (
      this.repository && context.engagement?.id
        ? await this.repository.listRecords(context.engagement.id)
        : []
    );
    const types = new Set(records.map((record) => record.type));
    const missing = requiredTypes.filter((type) => !types.has(type));

    return Object.freeze({
      ok: missing.length === 0,
      required: requiredTypes,
      missing,
      transitionId,
    });
  }

  async evaluateTransition(context = {}) {
    return this.evaluate(context);
  }

  async assert(context = {}) {
    const result = await this.evaluate(context);
    if (!result.ok) {
      const error = new Error(`Missing Studio requirements: ${result.missing.join(', ')}`);
      error.code = 'STUDIO_REQUIREMENTS_INCOMPLETE';
      error.status = 422;
      error.details = result;
      throw error;
    }
    return result;
  }
}

export default StudioRequirementEvaluator;
