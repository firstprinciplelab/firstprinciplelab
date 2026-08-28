'use strict';

import defaultConfig from '#configs/rawnode-release-workflow.js';
import WorkflowRegistry from '#app/Workflow/Runtime/WorkflowRegistry.js';
import WorkflowEngine from '#app/Workflow/Runtime/WorkflowEngine.js';
import WorkflowCsrf from '#app/Workflow/Security/WorkflowCsrf.js';
import MemoryWorkflowRepository from '#app/Workflow/Persistence/MemoryWorkflowRepository.js';
import RawMongoWorkflowRepository from '#app/Workflow/Persistence/RawMongoWorkflowRepository.js';
import { WorkflowConfigurationError } from '#app/Workflow/Errors/WorkflowErrors.js';
import RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1 from '../Definitions/RawNodeReleaseEvidenceApprovalWorkflowV1.js';
import RawNodeReleaseWorkflowPolicy from '../Authorization/RawNodeReleaseWorkflowPolicy.js';
import RawNodeReleaseRequirementEvaluator from './RawNodeReleaseRequirementEvaluator.js';
import RawNodeReleaseProjectionCompiler from './RawNodeReleaseProjectionCompiler.js';
import RawNodeReleaseWorkflowApplicationService from '../Services/RawNodeReleaseWorkflowApplicationService.js';
import resolveRawNodeReleaseSubject from '../Subjects/RawNodeReleaseSubject.js';

const RUNTIME_KEY = Symbol.for('FirstPrincipleLab.RawNodeReleaseWorkflow.Runtime');

export function createRawNodeReleaseWorkflowRuntime(options = {}) {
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

  if (config.enabled === false) throw new WorkflowConfigurationError('RawNode Release Workflow is disabled.');
  if (config.production && config.driver === 'memory') {
    throw new WorkflowConfigurationError('The memory RawNode release workflow driver is forbidden in production.', { code: 'RAWNODE_RELEASE_WORKFLOW_MEMORY_DRIVER_FORBIDDEN' });
  }

  const repository = options.repository || createRepository(config, options.database);
  const registry = options.registry || new WorkflowRegistry();
  registry.register(RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1, { active: true });
  const policy = options.policy || new RawNodeReleaseWorkflowPolicy({
    production: config.production,
    allowDevelopmentSeparationOverride: config.allowDevelopmentSeparationOverride,
  });
  const requirements = options.requirements || new RawNodeReleaseRequirementEvaluator();
  const csrf = options.csrf || new WorkflowCsrf({ ...config.csrf, production: config.production });
  const projectionCompiler = options.projectionCompiler || new RawNodeReleaseProjectionCompiler({
    secret: config.projection.secret,
    production: config.production,
  });
  const subjectProvider = options.subjectProvider || ((subjectId) => resolveRawNodeReleaseSubject(subjectId));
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
  const service = options.service || new RawNodeReleaseWorkflowApplicationService({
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
    definition: RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1,
    snapshot() {
      return Object.freeze({
        enabled: config.enabled,
        driver: repository.name || config.driver,
        production: config.production,
        registry: registry.snapshot(),
        definition: {
          id: RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1.id,
          version: RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1.version,
          fingerprint: RAWNODE_RELEASE_EVIDENCE_APPROVAL_WORKFLOW_V1.fingerprint,
        },
      });
    },
  });
}

export function getRawNodeReleaseWorkflowRuntime(options = {}) {
  const existing = globalThis[RUNTIME_KEY];
  if (existing) return existing;
  const runtime = createRawNodeReleaseWorkflowRuntime(options);
  globalThis[RUNTIME_KEY] = runtime;
  return runtime;
}

export function resetRawNodeReleaseWorkflowRuntime() {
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
    `Unsupported RawNode release workflow driver '${config.driver}'.`,
    { code: 'RAWNODE_RELEASE_WORKFLOW_DRIVER_INVALID', details: { driver: config.driver, supported: ['memory', 'rawmongo'] } },
  );
}

export default getRawNodeReleaseWorkflowRuntime;
