'use strict';

import WorkflowInstance from '../Contracts/WorkflowInstance.js';
import TransitionCommand from '../Contracts/TransitionCommand.js';
import { publicationWorkflowInstanceId } from '../Support/ids.js';
import { deepFreeze } from '../Support/canonical.js';
import {
  DEFAULT_PUBLICATION_SUBJECT_ID,
} from '../Subjects/SdspaPublicationSubject.js';

export class WorkflowApplicationService {
  constructor(options = {}) {
    this.registry = options.registry;
    this.repository = options.repository;
    this.engine = options.engine;
    this.policy = options.policy;
    this.csrf = options.csrf;
    this.subjectProvider = options.subjectProvider;
    this.config = options.config || {};
  }

  async ensurePublicationInstance(
    actor,
    subjectId = DEFAULT_PUBLICATION_SUBJECT_ID,
  ) {
    const definition = this.registry.require('publication-approval', '1.0.0');
    await this.repository.saveDefinition(definition);
    const existing = await this.repository.findInstanceBySubject(
      'publication',
      subjectId,
    );
    if (existing) return existing;

    const subject = await this.subjectProvider(subjectId);
    const instance = new WorkflowInstance({
      id: publicationWorkflowInstanceId(subject.id),
      definitionId: definition.id,
      definitionVersion: definition.version,
      definitionFingerprint: definition.fingerprint,
      subjectType: subject.type,
      subjectId: subject.id,
      subjectRevision: subject.revisionId,
      subjectFingerprint: subject.fingerprint,
      organizationId:
        actor?.organizationId
        || this.config.organizationId
        || 'first-principle-lab',
      state: definition.initialState,
      version: 1,
      authorId: subject.authorId,
      createdBy: actor?.id || subject.authorId || 'system',
      metadata: {
        source: 'fpl-research-publication-vertical-slice-v0.5.0',
        publicationCandidate: true,
      },
    });

    try {
      return await this.repository.createInstance(instance);
    } catch (error) {
      const raced = await this.repository.findInstanceBySubject(
        'publication',
        subjectId,
      );
      if (raced) return raced;
      throw error;
    }
  }

  async publicationWorkspace(
    actor,
    subjectId = DEFAULT_PUBLICATION_SUBJECT_ID,
  ) {
    actor.assertAuthenticated();
    const instance = await this.ensurePublicationInstance(actor, subjectId);
    const definition = this.registry.require(
      instance.definitionId,
      instance.definitionVersion,
    );
    const subject = await this.subjectProvider(subjectId);
    const snapshot = await this.repository.snapshot(instance.id);
    const transitions = definition
      .transitionsFrom(instance.state)
      .filter((transition) => {
        try {
          this.policy.authorize({
            actor,
            transition,
            instance,
            subject,
          });
          return true;
        } catch {
          return false;
        }
      });

    const tasks = await this.repository.listTasks({
      actor,
      status: 'open',
      organizationId: instance.organizationId,
    });
    const csrfToken = this.csrf.issue(actor, instance.id, instance.version);

    return deepFreeze({
      actor,
      subject,
      instance,
      definition,
      snapshot,
      availableTransitions: transitions,
      csrfToken,
      tasks,
      publicProjection: snapshot.projections.at(-1) || null,
    });
  }

  async workQueue(actor) {
    actor.assertAuthenticated();
    await this.ensurePublicationInstance(actor);
    const tasks = await this.repository.listTasks({
      actor,
      status: 'open',
      organizationId:
        actor.organizationId
        || this.config.organizationId
        || 'first-principle-lab',
    });
    const instances = await this.repository.listInstances({
      organizationId:
        actor.organizationId
        || this.config.organizationId
        || 'first-principle-lab',
    });
    return deepFreeze({ actor, tasks, instances });
  }

  async transition(input = {}) {
    const instance = await this.repository.getInstance(input.instanceId);
    if (!instance) {
      await this.ensurePublicationInstance(
        input.actor,
        input.subjectId || DEFAULT_PUBLICATION_SUBJECT_ID,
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

export default WorkflowApplicationService;
