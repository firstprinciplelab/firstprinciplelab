'use strict';

import PaymentScenario from './PaymentScenario.js';
import { clone } from '../support/index.js';
import { PaymentOperationDeniedError } from '../errors/PaymentStudioError.js';

export class PaymentScenarioRunner {
  constructor(options = {}) {
    this.studio = options.studio || null;
    this.manager = options.manager || null;
  }

  async run(definition, scenarioInput, options = {}) {
    if (!this.studio) {
      throw new PaymentOperationDeniedError(
        'Payment Studio is required to run payment scenarios.',
        { code: 'PAYMENT_SCENARIO_STUDIO_REQUIRED' },
      );
    }

    const scenario = PaymentScenario.create(scenarioInput);
    const validation = await this.studio.validateNamed(definition, {
      data: scenario.data,
      context: scenario.context,
      story: null,
      throw: false,
      execution: options.execute === true,
      reason: options.reason,
      approvalId: options.approvalId,
    });

    if (!validation.ok) {
      return {
        ok: false,
        stage: 'validation',
        scenario: scenario.name,
        validation,
      };
    }

    if (options.execute !== true) {
      return {
        ok: true,
        stage: 'planned',
        scenario: scenario.name,
        envelope: validation.envelope?.toJSON?.() || validation.envelope,
        expected: clone(scenario.expected),
      };
    }

    // Scenario execution must traverse the same command guard, idempotency,
    // approval, lock, audit, and provider adapter used by every other live
    // Payment Studio operation. Never call PaymentManager directly here.
    const result = await this.studio.execute(definition, {
      data: scenario.data,
      context: scenario.context,
      story: null,
      live: options.live === true,
      provider: options.provider,
      reason: options.reason,
      idempotencyKey: options.idempotencyKey,
      approvalId: options.approvalId,
      actor: options.actor,
      signal: options.signal,
    });

    return {
      ok: result?.ok !== false,
      stage: options.live === true && result?.planned !== true
        ? 'executed'
        : 'planned',
      scenario: scenario.name,
      result: clone(result),
      expected: clone(scenario.expected),
    };
  }
}

export default PaymentScenarioRunner;
