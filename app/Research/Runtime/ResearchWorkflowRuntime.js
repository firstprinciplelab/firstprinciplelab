'use strict';

import defaultConfig from '#configs/research-workflow.js';
import WorkflowRegistry from '#app/Workflow/Runtime/WorkflowRegistry.js';
import WorkflowEngine from '#app/Workflow/Runtime/WorkflowEngine.js';
import WorkflowCsrf from '#app/Workflow/Security/WorkflowCsrf.js';
import MemoryWorkflowRepository from '#app/Workflow/Persistence/MemoryWorkflowRepository.js';
import RawMongoWorkflowRepository from '#app/Workflow/Persistence/RawMongoWorkflowRepository.js';
import { WorkflowConfigurationError } from '#app/Workflow/Errors/WorkflowErrors.js';
import RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1 from '../Definitions/ResearchFindingVerificationWorkflowV1.js';
import ResearchWorkflowPolicy from '../Authorization/ResearchWorkflowPolicy.js';
import ResearchRequirementEvaluator from './ResearchRequirementEvaluator.js';
import VerifiedFindingProjectionCompiler from './VerifiedFindingProjectionCompiler.js';
import ResearchWorkflowApplicationService from '../Services/ResearchWorkflowApplicationService.js';
import resolveSdspaResearchFindingSubject from '../Subjects/SdspaResearchFindingSubject.js';

const RUNTIME_KEY = Symbol.for('FirstPrincipleLab.ResearchWorkflow.Runtime');

export function createResearchWorkflowRuntime(options = {}) {
  const config = Object.freeze({
    ...defaultConfig,
    ...(options.config || {}),
    csrf: Object.freeze({ ...defaultConfig.csrf, ...(options.config?.csrf || {}) }),
    projection: Object.freeze({ ...defaultConfig.projection, ...(options.config?.projection || {}) }),
    persistence: Object.freeze({
      ...defaultConfig.persistence,
      ...(options.config?.persistence || {}),
      collections: Object.freeze({
        ...defaultConfig.persistence.collections,
        ...(options.config?.persistence?.collections || {}),
      }),
    }),
  });

  if (config.enabled === false) throw new WorkflowConfigurationError('First Principle Lab Research Workflow is disabled.');
  if (config.production && config.driver === 'memory') {
    throw new WorkflowConfigurationError('The memory research workflow driver is forbidden in production.', { code: 'RESEARCH_WORKFLOW_MEMORY_DRIVER_FORBIDDEN' });
  }

  const repository = options.repository || createRepository(config, options.database);
  const registry = options.registry || new WorkflowRegistry();
  registry.register(RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1, { active: true });
  const policy = options.policy || new ResearchWorkflowPolicy({
    production: config.production,
    allowDevelopmentSeparationOverride: config.allowDevelopmentSeparationOverride,
  });
  const requirements = options.requirements || new ResearchRequirementEvaluator();
  const csrf = options.csrf || new WorkflowCsrf({ ...config.csrf, production: config.production });
  const projectionCompiler = options.projectionCompiler || new VerifiedFindingProjectionCompiler({
    secret: config.projection.secret,
    production: config.production,
  });
  const subjectProvider = options.subjectProvider || ((subjectId) => resolveSdspaResearchFindingSubject(subjectId));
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
  const service = options.service || new ResearchWorkflowApplicationService({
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
    definition: RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1,
    snapshot() {
      return Object.freeze({
        enabled: config.enabled,
        driver: repository.name || config.driver,
        production: config.production,
        registry: registry.snapshot(),
        definition: {
          id: RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1.id,
          version: RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1.version,
          fingerprint: RESEARCH_FINDING_VERIFICATION_WORKFLOW_V1.fingerprint,
        },
      });
    },
  });
}

export function getResearchWorkflowRuntime(options = {}) {
  const existing = globalThis[RUNTIME_KEY];
  if (existing) return existing;
  const runtime = createResearchWorkflowRuntime(options);
  globalThis[RUNTIME_KEY] = runtime;
  return runtime;
}

export function resetResearchWorkflowRuntime() {
  const existing = globalThis[RUNTIME_KEY] || null;
  delete globalThis[RUNTIME_KEY];
  return existing;
}

function createRepository(config, database) {
  if (config.driver === 'memory') return new MemoryWorkflowRepository();
  if (['rawmongo', 'mongo'].includes(config.driver)) {
    return new RawMongoWorkflowRepository(database, {
      collections: config.persistence.collections,
      requireTransactions: config.persistence.requireTransactions,
    });
  }
  throw new WorkflowConfigurationError(
    `Unsupported research workflow driver '${config.driver}'.`,
    { code: 'RESEARCH_WORKFLOW_DRIVER_INVALID', details: { driver: config.driver, supported: ['memory', 'rawmongo'] } },
  );
}

export default getResearchWorkflowRuntime;
