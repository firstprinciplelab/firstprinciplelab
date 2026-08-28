'use strict';

import { performance } from 'node:perf_hooks';

async function callFirst(target, candidates, variants) {
  for (const name of candidates) {
    if (typeof target?.[name] !== 'function') continue;

    for (const arguments_ of variants) {
      try {
        const value = await target[name](...arguments_);
        if (value !== undefined) return { method: name, value };
      } catch {
        // Continue through compatible contracts.
      }
    }
  }

  return { method: null, value: undefined };
}

function candidates(runtime) {
  return [
    runtime?.workflow,
    runtime?.workflowRuntime,
    runtime?.workflowService,
    runtime?.services?.workflow,
    runtime?.workflow?.repository,
    runtime?.workflowRepository,
  ].filter(Boolean);
}

export default class WorkflowProbe {
  constructor({ instanceId = '', subjectId = 'FPL-TR-2026-001' } = {}) {
    this.instanceId = instanceId;
    this.subjectId = subjectId;
  }

  async run({ report, runtime }) {
    const started = performance.now();
    const targets = candidates(runtime);

    if (!targets.length) {
      return report.blocked(
        'workflow.durability',
        'Durable publication workflow',
        'The commissioned runtime does not expose a workflow service or repository.',
        null,
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    let instance = null;
    let method = null;

    for (const target of targets) {
      if (this.instanceId) {
        const result = await callFirst(
          target,
          ['findInstance', 'getInstance', 'instance', 'findById'],
          [
            [this.instanceId],
            [{ id: this.instanceId, instanceId: this.instanceId }],
          ],
        );

        if (result.value) {
          instance = result.value;
          method = result.method;
          break;
        }
      }

      const result = await callFirst(
        target,
        [
          'findInstanceBySubject',
          'getInstanceBySubject',
          'findBySubject',
          'instanceForSubject',
        ],
        [
          [this.subjectId],
          [{ subjectId: this.subjectId }],
        ],
      );

      if (result.value) {
        instance = result.value;
        method = result.method;
        break;
      }
    }

    if (!instance) {
      return report.fail(
        'workflow.durability',
        'Durable publication workflow',
        'The publication workflow instance could not be resolved from durable persistence.',
        { instanceId: this.instanceId || null, subjectId: this.subjectId },
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const evidence = {
      method,
      instanceId: String(instance.id || instance.instanceId || instance._id || 'unknown'),
      subjectId: instance.subjectId || instance.subject?.id || this.subjectId,
      state: instance.state || instance.currentState || null,
      version: instance.version ?? null,
      definitionId: instance.definitionId || instance.workflowDefinitionId || null,
      definitionVersion: instance.definitionVersion || null,
      projectionId: instance.publicProjectionId || null,
    };

    return report.pass(
      'workflow.durability',
      'Durable publication workflow',
      'The publication workflow instance is resolvable from the commissioned runtime.',
      evidence,
      true,
      Math.round((performance.now() - started) * 100) / 100,
    );
  }
}
