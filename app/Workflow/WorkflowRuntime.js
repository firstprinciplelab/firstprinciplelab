'use strict';

import defaultConfig from '#configs/workflow.js';
import WorkflowRegistry from './Runtime/WorkflowRegistry.js';
import WorkflowEngine from './Runtime/WorkflowEngine.js';
import RequirementEvaluator from './Runtime/RequirementEvaluator.js';
import PublicProjectionCompiler from './Runtime/PublicProjectionCompiler.js';
import PublicationWorkflowPolicy from './Authorization/PublicationWorkflowPolicy.js';
import WorkflowCsrf from './Security/WorkflowCsrf.js';
import MemoryWorkflowRepository from './Persistence/MemoryWorkflowRepository.js';
import RawMongoWorkflowRepository from './Persistence/RawMongoWorkflowRepository.js';
import WorkflowApplicationService from './Services/WorkflowApplicationService.js';
import PUBLICATION_APPROVAL_WORKFLOW_V1 from './Definitions/PublicationApprovalWorkflowV1.js';
import resolveSdspaPublicationSubject from './Subjects/SdspaPublicationSubject.js';
import { WorkflowConfigurationError } from './Errors/WorkflowErrors.js';

const RUNTIME_KEY = Symbol.for('FirstPrincipleLab.Workflow.Runtime');

export function createWorkflowRuntime(options = {}) {
  const config = Object.freeze({
    ...defaultConfig,
    ...(options.config || {}),
    csrf: Object.freeze({
      ...defaultConfig.csrf,
      ...(options.config?.csrf || {}),
    }),
    projection: Object.freeze({
      ...defaultConfig.projection,
      ...(options.config?.projection || {}),
    }),
    persistence: Object.freeze({
      ...defaultConfig.persistence,
      ...(options.config?.persistence || {}),
      collections: Object.freeze({
        ...defaultConfig.persistence.collections,
        ...(options.config?.persistence?.collections || {}),
      }),
    }),
  });

  if (config.enabled === false) {
    throw new WorkflowConfigurationError('First Principle Lab Workflow is disabled.');
  }
  if (config.production && config.driver === 'memory') {
    throw new WorkflowConfigurationError(
      'The memory workflow driver is forbidden in production.',
      { code: 'WORKFLOW_MEMORY_DRIVER_FORBIDDEN' },
    );
  }

  const repository = options.repository || createRepository(
    config,
    options.database,
  );
  const registry = options.registry || new WorkflowRegistry();
  registry.register(PUBLICATION_APPROVAL_WORKFLOW_V1, { active: true });

  const policy = options.policy || new PublicationWorkflowPolicy({
    production: config.production,
    allowDevelopmentSeparationOverride:
      config.allowDevelopmentSeparationOverride,
  });
  const requirements = options.requirements || new RequirementEvaluator();
  const csrf = options.csrf || new WorkflowCsrf({
    ...config.csrf,
    production: config.production,
  });
  const projectionCompiler =
    options.projectionCompiler
    || new PublicProjectionCompiler({
      secret: config.projection.secret,
      production: config.production,
    });
  const subjectProvider =
    options.subjectProvider
    || ((subjectId) => resolveSdspaPublicationSubject(subjectId));

  const engine = options.engine || new WorkflowEngine({
    registry,
    repository,
    policy,
    requirements,
    projectionCompiler,
    subjectProvider,
    events: options.events || null,
    clock: options.clock,
  });
  const service = options.service || new WorkflowApplicationService({
    registry,
    repository,
    engine,
    policy,
    requirements,
    csrf,
    subjectProvider,
    config,
  });

  return Object.freeze({
    config,
    registry,
    repository,
    policy,
    requirements,
    csrf,
    projectionCompiler,
    subjectProvider,
    engine,
    service,
    definition: PUBLICATION_APPROVAL_WORKFLOW_V1,
    snapshot() {
      return Object.freeze({
        enabled: config.enabled,
        driver: repository.name || config.driver,
        production: config.production,
        registry: registry.snapshot(),
        definition: {
          id: PUBLICATION_APPROVAL_WORKFLOW_V1.id,
          version: PUBLICATION_APPROVAL_WORKFLOW_V1.version,
          fingerprint: PUBLICATION_APPROVAL_WORKFLOW_V1.fingerprint,
        },
      });
    },
  });
}

export function getWorkflowRuntime(options = {}) {
  const existing = globalThis[RUNTIME_KEY];
  if (existing) return existing;
  const runtime = createWorkflowRuntime(options);
  globalThis[RUNTIME_KEY] = runtime;
  return runtime;
}

export function resetWorkflowRuntime() {
  const existing = globalThis[RUNTIME_KEY] || null;
  delete globalThis[RUNTIME_KEY];
  return existing;
}

function createRepository(config, database) {
  if (config.driver === 'memory') {
    return new MemoryWorkflowRepository();
  }
  if (['rawmongo', 'mongo'].includes(config.driver)) {
    return new RawMongoWorkflowRepository(database, {
      collections: config.persistence.collections,
      requireTransactions: config.persistence.requireTransactions,
    });
  }
  throw new WorkflowConfigurationError(
    `Unsupported workflow driver '${config.driver}'.`,
    {
      code: 'WORKFLOW_DRIVER_INVALID',
      details: { driver: config.driver, supported: ['memory', 'rawmongo'] },
    },
  );
}

export default getWorkflowRuntime;
