'use strict';

import { deepFreeze } from '../intelligence/support.js';

export class DesignSystemPolicyEngine {
  constructor(options = {}) {
    this.options = Object.freeze({
      requireCompatibility: options.requireCompatibility !== false,
      requireMigrationPlan: options.requireMigrationPlan === true,
      requireSafeMigration: options.requireSafeMigration === true,
    });
    this.policies = [];
    this.maxPolicies = Math.max(1, Number(options.maxPolicies || 1_000));
    for (const policy of options.policies || []) this.register(policy);
  }

  register(policy) {
    if (!policy || typeof policy.evaluate !== 'function') throw new TypeError('Design policy requires evaluate().');
    if (this.policies.length >= this.maxPolicies) throw Object.assign(new RangeError('Design policy limit exceeded.'), { code: 'CSS_DESIGN_POLICY_LIMIT' });
    this.policies.push(policy);
    this.policies.sort((left, right) => Number(right.priority || 0) - Number(left.priority || 0));
    return this;
  }

  async evaluate(context = {}) {
    const issues = [];
    if (this.options.requireCompatibility && context.compatibility?.compatible === false) {
      issues.push({
        level: 'error',
        code: 'CSS_DESIGN_COMPATIBILITY_REQUIRED',
        message: 'The design-system release contains breaking compatibility changes.',
        details: context.compatibility.breaking || [],
      });
    }
    if (this.options.requireMigrationPlan && !context.migration) {
      issues.push({ level: 'error', code: 'CSS_DESIGN_MIGRATION_PLAN_REQUIRED', message: 'A token migration plan is required.' });
    }
    if (this.options.requireSafeMigration && context.migration?.safe === false) {
      issues.push({ level: 'error', code: 'CSS_DESIGN_MIGRATION_UNSAFE', message: 'The token migration plan is not classified as safe.', details: context.migration });
    }

    for (const policy of this.policies) {
      const result = await policy.evaluate(context);
      if (result === true || result == null) continue;
      if (Array.isArray(result)) issues.push(...result);
      else issues.push(typeof result === 'string'
        ? { level: 'error', code: policy.code || 'CSS_DESIGN_POLICY_FAILED', message: result }
        : result);
    }
    return deepFreeze({ ok: !issues.some((issue) => issue.level === 'error'), issues });
  }
}

export default DesignSystemPolicyEngine;
