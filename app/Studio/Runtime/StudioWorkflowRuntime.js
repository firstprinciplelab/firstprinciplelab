'use strict';

import studioConfig from '#configs/studio.js';
import STUDIO_ENGAGEMENT_WORKFLOW_V1 from '../Definitions/StudioEngagementWorkflowV1.js';
import StudioWorkflowPolicy from '../Authorization/StudioWorkflowPolicy.js';
import StudioRequirementEvaluator from './StudioRequirementEvaluator.js';
import ClientPortalProjectionCompiler from './ClientPortalProjectionCompiler.js';
import StudioInternalProjectionCompiler from './StudioInternalProjectionCompiler.js';
import MemoryStudioRepository from '../Persistence/MemoryStudioRepository.js';
import RawMongoStudioRepository from '../Persistence/RawMongoStudioRepository.js';

let runtimePromise = null;

async function loadSharedWorkflow() {
  const [
    { default: WorkflowRegistry },
    { default: WorkflowEngine },
    { default: MemoryWorkflowRepository },
    { default: RawMongoWorkflowRepository },
  ] = await Promise.all([
    import('#app/Workflow/Runtime/WorkflowRegistry.js'),
    import('#app/Workflow/Runtime/WorkflowEngine.js'),
    import('#app/Workflow/Persistence/MemoryWorkflowRepository.js'),
    import('#app/Workflow/Persistence/RawMongoWorkflowRepository.js'),
  ]);
  return { WorkflowRegistry, WorkflowEngine, MemoryWorkflowRepository, RawMongoWorkflowRepository };
}

function registerDefinition(registry, definition) {
  for (const method of ['register', 'add', 'define']) {
    if (typeof registry?.[method] === 'function') {
      registry[method](definition);
      return;
    }
  }
  throw new Error('The shared WorkflowRegistry does not expose a supported registration method.');
}

export async function bootStudioRuntime(options = {}) {
  if (runtimePromise && options.force !== true) return runtimePromise;

  runtimePromise = (async () => {
    const config = { ...studioConfig, ...(options.config || {}) };
    const database = options.database || null;
    const studioRepository = options.studioRepository || (
      config.driver === 'rawmongo'
        ? new RawMongoStudioRepository(database, {
          requireTransactions: config.requireTransactions,
          engagementsCollection: config.collections.engagements,
          recordsCollection: config.collections.records,
          auditCollection: config.collections.audit,
          outboxCollection: config.collections.outbox,
          projectionsCollection: config.collections.clientProjections,
        })
        : new MemoryStudioRepository()
    );

    const shared = await loadSharedWorkflow();
    const workflowRepository = options.workflowRepository || (
      config.driver === 'rawmongo'
        ? new shared.RawMongoWorkflowRepository(database, {
          requireTransactions: config.requireTransactions,
        })
        : new shared.MemoryWorkflowRepository()
    );

    const registry = new shared.WorkflowRegistry();
    registerDefinition(registry, STUDIO_ENGAGEMENT_WORKFLOW_V1);

    const policy = new StudioWorkflowPolicy();
    const requirements = new StudioRequirementEvaluator({ repository: studioRepository });
    const clientProjectionCompiler = new ClientPortalProjectionCompiler();
    const internalProjectionCompiler = new StudioInternalProjectionCompiler();

    const engine = new shared.WorkflowEngine({
      registry,
      repository: workflowRepository,
      policy,
      requirementEvaluator: requirements,
      requirements,
      projectionCompiler: clientProjectionCompiler,
    });

    return Object.freeze({
      config,
      database,
      registry,
      engine,
      workflowRepository,
      studioRepository,
      policy,
      requirements,
      clientProjectionCompiler,
      internalProjectionCompiler,
      definition: STUDIO_ENGAGEMENT_WORKFLOW_V1,
    });
  })();

  return runtimePromise;
}

export async function getStudioRuntime(options = {}) {
  return bootStudioRuntime(options);
}

export function resetStudioRuntime() {
  runtimePromise = null;
}
