'use strict';

export class SecurityPlaybookValidator {
  validate(playbook, operations) {
    const contract = typeof playbook?.describe === 'function' ? playbook.describe() : playbook;
    const issues = [];
    const ids = new Set();
    for (const step of contract.steps || []) {
      if (ids.has(step.id)) issues.push({ code: 'SECURITY_PLAYBOOK_STEP_DUPLICATE', severity: 'error', step: step.id });
      ids.add(step.id);
      if (!operations.get(step.operation)) issues.push({ code: 'SECURITY_PLAYBOOK_OPERATION_MISSING', severity: 'error', operation: step.operation });
    }
    return { ok: !issues.some((issue) => issue.severity === 'error'), issues };
  }
}

export class SecurityPlaybookCompiler {
  constructor(options = {}) {
    this.operations = options.operations;
    this.validator = options.validator || new SecurityPlaybookValidator();
  }
  compile(playbook, input = {}) {
    const contract = typeof playbook?.describe === 'function' ? playbook.describe() : playbook;
    const validation = this.validator.validate(contract, this.operations);
    if (!validation.ok) {
      const error = new Error(`Security playbook [${contract.id}] is invalid.`);
      error.issues = validation.issues;
      throw error;
    }
    return {
      schemaVersion: 1,
      id: contract.id,
      title: contract.title,
      severity: contract.severity,
      input,
      steps: contract.steps.map((step) => ({
        ...step,
        input: { ...step.input, ...(input?.steps?.[step.id] || {}) },
      })),
      verification: contract.verification,
    };
  }
}

export class SecurityPlaybookRunner {
  constructor(options = {}) {
    this.compiler = options.compiler;
    this.operations = options.operations;
    this.guard = options.guard;
    this.runner = options.runner;
  }
  plan(playbook, input = {}, options = {}) {
    const compiled = this.compiler.compile(playbook, input);
    return {
      ...compiled,
      plans: compiled.steps.map((step) => ({
        step: step.id,
        operation: step.operation,
        plan: this.guard.createPlan(this.operations.require(step.operation), step.input, options),
      })),
    };
  }
  async apply(playbook, input = {}, options = {}) {
    const planned = this.plan(playbook, input, options);
    if (options.apply !== true) return { ok: true, planOnly: true, playbook: planned };
    const results = [];
    for (const item of planned.plans) {
      const definition = this.operations.require(item.operation);
      try {
        results.push({ step: item.step, result: await this.runner.run(definition, item.plan, options) });
      } catch (error) {
        results.push({ step: item.step, error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } });
        const step = planned.steps.find((entry) => entry.id === item.step);
        if (!step?.continueOnError) throw error;
      }
    }
    return { ok: results.every((entry) => !entry.error), playbook: planned.id, results };
  }
}
