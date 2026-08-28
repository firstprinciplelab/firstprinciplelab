'use strict';

import WorkflowInstance from '#app/Workflow/Contracts/WorkflowInstance.js';
import TransitionCommand from '#app/Workflow/Contracts/TransitionCommand.js';
import { deepFreeze } from '#app/Workflow/Support/canonical.js';
import { researchWorkflowInstanceId } from '../Support/ids.js';
import { DEFAULT_RESEARCH_FINDING_ID } from '../Subjects/SdspaResearchFindingSubject.js';

export class ResearchWorkflowApplicationService {
  constructor(options = {}) {
    this.registry = options.registry;
    this.repository = options.repository;
    this.engine = options.engine;
    this.policy = options.policy;
    this.requirements = options.requirements;
    this.csrf = options.csrf;
    this.subjectProvider = options.subjectProvider;
    this.config = options.config || {};
  }

  async ensureResearchInstance(actor, subjectId = DEFAULT_RESEARCH_FINDING_ID) {
    const definition = this.registry.require('research-finding-verification', '1.0.0');
    await this.repository.saveDefinition(definition);
    const subject = await this.subjectProvider(subjectId);
    const existing = await this.repository.findInstanceBySubject(subject.type, subject.id);
    if (existing) return existing;

    const instance = new WorkflowInstance({
      id: researchWorkflowInstanceId(subject.id),
      definitionId: definition.id,
      definitionVersion: definition.version,
      definitionFingerprint: definition.fingerprint,
      subjectType: subject.type,
      subjectId: subject.id,
      subjectRevision: subject.revisionId,
      subjectFingerprint: subject.fingerprint,
      organizationId: actor?.organizationId || this.config.organizationId || 'first-principle-lab',
      state: definition.initialState,
      version: 1,
      authorId: subject.authorId,
      createdBy: actor?.id || subject.authorId || 'system',
      metadata: {
        source: 'fpl-research-publication-vertical-slice-v0.5.0',
        projectId: subject.projectId,
        questionId: subject.questionId,
        researchFindingWorkflow: true,
      },
    });

    try {
      return await this.repository.createInstance(instance);
    } catch (error) {
      const raced = await this.repository.findInstanceBySubject(subject.type, subject.id);
      if (raced) return raced;
      throw error;
    }
  }

  async researchWorkspace(actor, subjectId = DEFAULT_RESEARCH_FINDING_ID) {
    actor.assertAuthenticated();
    const instance = await this.ensureResearchInstance(actor, subjectId);
    const definition = this.registry.require(instance.definitionId, instance.definitionVersion);
    const subject = await this.subjectProvider(instance.subjectId);
    const snapshot = await this.repository.snapshot(instance.id);
    const transitions = definition.transitionsFrom(instance.state).filter((transition) => {
      try {
        this.policy.authorize({ actor, transition, instance, subject });
        return true;
      } catch {
        return false;
      }
    });
    const tasks = await this.repository.listTasks({
      actor,
      status: 'open',
      organizationId: instance.organizationId,
      instanceId: instance.id,
    });
    return deepFreeze({
      actor,
      subject,
      instance,
      definition,
      snapshot,
      availableTransitions: transitions,
      csrfToken: this.csrf.issue(actor, instance.id, instance.version),
      tasks,
      publicProjection: snapshot.projections.at(-1) || null,
    });
  }

  async workQueue(actor) {
    actor.assertAuthenticated();
    const instance = await this.ensureResearchInstance(actor);
    const tasks = await this.repository.listTasks({
      actor,
      status: 'open',
      organizationId: instance.organizationId,
    });
    const instances = (await this.repository.listInstances({
      organizationId: instance.organizationId,
      definitionId: 'research-finding-verification',
    })).filter((entry) => entry.definitionId === 'research-finding-verification');
    return deepFreeze({ actor, tasks, instances });
  }

  async transition(input = {}) {
    let instance = await this.repository.getInstance(input.instanceId);
    if (!instance) {
      instance = await this.ensureResearchInstance(
        input.actor,
        input.subjectId || DEFAULT_RESEARCH_FINDING_ID,
      );
    }
    this.csrf.verify(
      input.csrfToken,
      input.actor,
      input.instanceId,
      input.expectedVersion,
    );
    return await this.engine.execute(new TransitionCommand(input));
  }
}

export default ResearchWorkflowApplicationService;
