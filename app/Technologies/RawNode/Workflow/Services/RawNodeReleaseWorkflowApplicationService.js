'use strict';

import WorkflowInstance from '#app/Workflow/Contracts/WorkflowInstance.js';
import TransitionCommand from '#app/Workflow/Contracts/TransitionCommand.js';
import { deepFreeze } from '#app/Workflow/Support/canonical.js';
import { rawNodeReleaseWorkflowInstanceId } from '../Support/ids.js';
import { DEFAULT_RAWNODE_RELEASE_ID } from '../Subjects/RawNodeReleaseSubject.js';

export class RawNodeReleaseWorkflowApplicationService {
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

  async ensureReleaseInstance(actor, subjectId = DEFAULT_RAWNODE_RELEASE_ID) {
    const definition = this.registry.require('rawnode-release-evidence-approval', '1.0.0');
    await this.repository.saveDefinition(definition);
    const subject = await this.subjectProvider(subjectId);
    const existing = await this.repository.findInstanceBySubject(subject.type, subject.id);
    if (existing) return existing;

    const instance = new WorkflowInstance({
      id: rawNodeReleaseWorkflowInstanceId(subject.id),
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
      authorId: subject.maintainerId,
      createdBy: actor?.id || subject.maintainerId || 'system',
      metadata: {
        source: 'fpl-rawnode-record-graph-v0.4.0',
        releaseVersion: subject.version,
        rawNodeReleaseWorkflow: true,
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

  async releaseWorkspace(actor, subjectId = DEFAULT_RAWNODE_RELEASE_ID) {
    actor.assertAuthenticated();
    const instance = await this.ensureReleaseInstance(actor, subjectId);
    const definition = this.registry.require(instance.definitionId, instance.definitionVersion);
    const subject = await this.subjectProvider(instance.subjectId);
    const snapshot = await this.repository.snapshot(instance.id);
    const authorizedTransitions = definition.transitionsFrom(instance.state).filter((transition) => {
      try {
        this.policy.authorize({ actor, transition, instance, subject });
        return true;
      } catch {
        return false;
      }
    });
    const transitionControls = authorizedTransitions.map((transition) => {
      const evaluation = this.requirements.evaluate(transition.requirements, {
        definition,
        transition,
        instance,
        subject,
        snapshot,
        actor,
      });
      return deepFreeze({
        transition,
        ready: evaluation.ok,
        failures: evaluation.failures,
      });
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
      availableTransitions: authorizedTransitions,
      transitionControls,
      csrfToken: this.csrf.issue(actor, instance.id, instance.version),
      tasks,
      publicProjection: snapshot.projections.at(-1) || null,
    });
  }

  async workQueue(actor) {
    actor.assertAuthenticated();
    const instance = await this.ensureReleaseInstance(actor);
    const tasks = await this.repository.listTasks({
      actor,
      status: 'open',
      organizationId: instance.organizationId,
    });
    const instances = (await this.repository.listInstances({
      organizationId: instance.organizationId,
      definitionId: 'rawnode-release-evidence-approval',
    })).filter((entry) => entry.definitionId === 'rawnode-release-evidence-approval');
    return deepFreeze({ actor, tasks, instances });
  }

  async transition(input = {}) {
    let instance = await this.repository.getInstance(input.instanceId);
    if (!instance) {
      instance = await this.ensureReleaseInstance(
        input.actor,
        input.subjectId || DEFAULT_RAWNODE_RELEASE_ID,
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

export default RawNodeReleaseWorkflowApplicationService;
