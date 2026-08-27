'use strict';

import WorkflowInstance from '../Contracts/WorkflowInstance.js';
import TransitionResult from '../Contracts/TransitionResult.js';
import {
  WorkflowConflictError,
  WorkflowConfigurationError,
  WorkflowNotFoundError,
  WorkflowValidationError,
} from '../Errors/WorkflowErrors.js';
import { sha256, stableValue } from '../Support/canonical.js';
import { workflowId } from '../Support/ids.js';
import WORKFLOW_EVENTS from '../Events/WorkflowEvents.js';

export class WorkflowEngine {
  constructor(options = {}) {
    this.registry = required(options.registry, 'Workflow registry');
    this.repository = required(options.repository, 'Workflow repository');
    this.policy = required(options.policy, 'Workflow policy');
    this.requirements = required(options.requirements, 'Workflow requirement evaluator');
    this.projectionCompiler = required(options.projectionCompiler, 'Public projection compiler');
    this.subjectProvider = required(options.subjectProvider, 'Workflow subject provider');
    this.events = options.events || null;
    this.clock = options.clock || (() => new Date());
  }

  async execute(command) {
    const result = await this.repository.withTransaction(async (repository) => {
      const idempotent = await repository.getIdempotency(
        command.instanceId,
        command.idempotencyKey,
      );
      if (idempotent?.result) {
        return new TransitionResult({
          ...idempotent.result,
          idempotent: true,
        });
      }

      const stored = await repository.getInstance(command.instanceId);
      if (!stored) {
        throw new WorkflowNotFoundError(
          `Workflow instance '${command.instanceId}' was not found.`,
        );
      }

      const instance = new WorkflowInstance(stored);
      if (instance.version !== command.expectedVersion) {
        throw new WorkflowConflictError(
          `Workflow instance '${instance.id}' is at version ${instance.version}, not ${command.expectedVersion}.`,
          {
            details: {
              expectedVersion: command.expectedVersion,
              actualVersion: instance.version,
            },
          },
        );
      }

      const definition = this.registry.require(
        instance.definitionId,
        instance.definitionVersion,
      );
      if (definition.fingerprint !== instance.definitionFingerprint) {
        throw new WorkflowConfigurationError(
          'The workflow instance definition fingerprint does not match the registered definition.',
          { code: 'WORKFLOW_DEFINITION_FINGERPRINT_MISMATCH' },
        );
      }

      const transition = definition.transition(command.transitionId);
      if (!transition) {
        throw new WorkflowValidationError(
          `Transition '${command.transitionId}' is not defined.`,
          { code: 'WORKFLOW_TRANSITION_UNKNOWN' },
        );
      }
      if (!transition.from.includes(instance.state)) {
        throw new WorkflowConflictError(
          `Transition '${transition.id}' is not available from '${instance.state}'.`,
          {
            code: 'WORKFLOW_TRANSITION_STATE_CONFLICT',
            details: {
              state: instance.state,
              transition: transition.id,
              from: transition.from,
            },
          },
        );
      }
      if (transition.reasonRequired && !command.reason) {
        throw new WorkflowValidationError(
          `Transition '${transition.id}' requires a reason.`,
          { code: 'WORKFLOW_TRANSITION_REASON_REQUIRED' },
        );
      }

      const actor = command.actor;
      const subject = await this.subjectProvider(instance.subjectId, {
        instance,
        definition,
        command,
      });
      this.policy.authorize({ actor, transition, instance, subject });

      const before = await repository.snapshot(instance.id);
      this.requirements.assert(transition.requirements, {
        definition,
        transition,
        instance,
        subject,
        snapshot: before,
        actor,
        command,
      });

      const occurredAt = new Date(command.occurredAt || this.clock()).toISOString();
      const next = instance.next({
        state: transition.to,
        updatedAt: occurredAt,
      });
      const transitionRecord = createTransitionRecord({
        instance,
        next,
        definition,
        transition,
        command,
        actor,
        occurredAt,
        sequence: before.transitions.length + 1,
      });

      await repository.compareAndSetInstance(
        instance.id,
        instance.version,
        next,
      );
      await repository.completeOpenTasks(
        instance.id,
        occurredAt,
        actor.id,
      );
      await repository.appendTransition(transitionRecord);

      const review = transition.effect.review
        ? await repository.appendReview(createReview({
            instance: next,
            transition,
            command,
            actor,
            occurredAt,
            stage: transition.effect.review,
          }))
        : null;

      const decision = transition.effect.decision
        ? await repository.appendDecision(createDecision({
            instance: next,
            transition,
            command,
            actor,
            occurredAt,
            kind: transition.effect.decision,
          }))
        : null;

      const approval = transition.effect.approval
        ? await repository.appendApproval(createApproval({
            instance: next,
            transition,
            command,
            actor,
            occurredAt,
            kind: transition.effect.approval,
          }))
        : null;

      const tasks = [];
      if (transition.task) {
        tasks.push(await repository.appendTask(createTask({
          instance: next,
          transition,
          occurredAt,
        })));
      }

      const priorAuditHash = before.audit.at(-1)?.hash || null;
      const audit = createAudit({
        instance,
        next,
        definition,
        transition,
        command,
        actor,
        occurredAt,
        sequence: before.audit.length + 1,
        priorAuditHash,
      });
      await repository.appendAudit(audit);

      const emitted = [
        eventRecord(WORKFLOW_EVENTS.TRANSITIONED, transitionRecord),
      ];
      if (tasks.length) emitted.push(eventRecord(WORKFLOW_EVENTS.TASK_CREATED, tasks[0]));
      if (review) emitted.push(eventRecord(WORKFLOW_EVENTS.REVIEW_RECORDED, review));
      if (decision) emitted.push(eventRecord(WORKFLOW_EVENTS.DECISION_RECORDED, decision));
      if (approval) emitted.push(eventRecord(WORKFLOW_EVENTS.APPROVAL_RECORDED, approval));

      let projection = null;
      if (transition.effect.projection) {
        const after = await repository.snapshot(next.id);
        projection = this.projectionCompiler.compile({
          instance: next,
          definition,
          subject,
          snapshot: after,
        });
        await repository.saveProjection(projection);
        emitted.push(eventRecord(
          WORKFLOW_EVENTS.PUBLIC_PROJECTION_COMPILED,
          projection,
        ));
      }

      for (const event of emitted) {
        await repository.appendOutbox({
          id: workflowId('wf-outbox'),
          instanceId: next.id,
          aggregateType: 'workflow-instance',
          aggregateId: next.id,
          event: event.name,
          payload: event.payload,
          status: 'pending',
          attempts: 0,
          nextAttemptAt: occurredAt,
          createdAt: occurredAt,
          updatedAt: occurredAt,
          requestId: command.requestId,
          correlationId: command.correlationId,
        });
      }

      const outcome = new TransitionResult({
        instance: next.toJSON(),
        transition: transitionRecord,
        review,
        decision,
        approval,
        projection,
        tasks,
        events: emitted,
      });

      await repository.saveIdempotency({
        id: workflowId('wf-idempotency'),
        instanceId: next.id,
        idempotencyKey: command.idempotencyKey,
        transitionId: transition.id,
        expectedVersion: command.expectedVersion,
        result: outcome.toJSON(),
        createdAt: occurredAt,
        expiresAt: null,
      });

      return outcome;
    });

    if (!result.idempotent) await this.dispatch(result.events);
    return result;
  }

  async dispatch(events) {
    for (const event of events || []) {
      try {
        if (typeof this.events?.dispatch === 'function') {
          await this.events.dispatch(event.name, event.payload);
        } else if (typeof this.events?.emit === 'function') {
          this.events.emit(event.name, event.payload);
        }
      } catch {
        // Durable outbox owns delivery recovery. A local event consumer cannot
        // roll back the already committed workflow transaction.
      }
    }
  }
}

function createTransitionRecord({
  instance,
  next,
  definition,
  transition,
  command,
  actor,
  occurredAt,
  sequence,
}) {
  return {
    id: workflowId('wf-transition'),
    instanceId: instance.id,
    sequence,
    workflowDefinition: definition.key(),
    definitionFingerprint: definition.fingerprint,
    transitionId: transition.id,
    transitionLabel: transition.label,
    from: instance.state,
    to: next.state,
    expectedVersion: command.expectedVersion,
    resultingVersion: next.version,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: [...actor.roles],
    organizationId: actor.organizationId || instance.organizationId,
    subjectType: instance.subjectType,
    subjectId: instance.subjectId,
    subjectRevision: instance.subjectRevision,
    reason: command.reason || null,
    requestId: command.requestId,
    correlationId: command.correlationId,
    occurredAt,
  };
}

function createReview({ instance, transition, command, actor, occurredAt, stage }) {
  return {
    id: workflowId('wf-review'),
    instanceId: instance.id,
    stage,
    outcome: 'approved',
    transitionId: transition.id,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: [...actor.roles],
    subjectRevision: instance.subjectRevision,
    comments: command.reason || null,
    createdAt: occurredAt,
  };
}

function createDecision({ instance, transition, command, actor, occurredAt, kind }) {
  return {
    id: workflowId('wf-decision'),
    instanceId: instance.id,
    kind,
    outcome: 'approved',
    transitionId: transition.id,
    actorId: actor.id,
    actorName: actor.name,
    subjectRevision: instance.subjectRevision,
    rationale: command.reason || 'Approved through the governed workflow transition.',
    createdAt: occurredAt,
  };
}

function createApproval({ instance, transition, command, actor, occurredAt, kind }) {
  return {
    id: workflowId('wf-approval'),
    instanceId: instance.id,
    kind,
    outcome: 'approved',
    transitionId: transition.id,
    actorId: actor.id,
    actorName: actor.name,
    subjectRevision: instance.subjectRevision,
    reason: command.reason,
    createdAt: occurredAt,
  };
}

function createTask({ instance, transition, occurredAt }) {
  return {
    id: workflowId('wf-task'),
    instanceId: instance.id,
    subjectType: instance.subjectType,
    subjectId: instance.subjectId,
    subjectRevision: instance.subjectRevision,
    role: String(transition.task.role),
    assigneeId: transition.task.assigneeId || null,
    label: String(transition.task.label || transition.label),
    transitionId: null,
    status: 'open',
    organizationId: instance.organizationId,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    completedAt: null,
    completedBy: null,
  };
}

function createAudit({
  instance,
  next,
  definition,
  transition,
  command,
  actor,
  occurredAt,
  sequence,
  priorAuditHash,
}) {
  const payload = {
    id: workflowId('wf-audit'),
    instanceId: instance.id,
    sequence,
    workflowDefinition: definition.key(),
    definitionFingerprint: definition.fingerprint,
    transitionId: transition.id,
    priorState: instance.state,
    newState: next.state,
    priorVersion: instance.version,
    newVersion: next.version,
    actorId: actor.id,
    actorRoles: [...actor.roles],
    organizationId: actor.organizationId || instance.organizationId,
    subjectType: instance.subjectType,
    subjectId: instance.subjectId,
    subjectRevision: instance.subjectRevision,
    reason: command.reason || null,
    requestId: command.requestId,
    correlationId: command.correlationId,
    occurredAt,
    previousHash: priorAuditHash,
  };
  return {
    ...payload,
    hash: sha256(stableValue(payload)),
  };
}

function eventRecord(name, payload) {
  return Object.freeze({ name, payload });
}

function required(value, name) {
  if (!value) throw new TypeError(`${name} is required.`);
  return value;
}

export default WorkflowEngine;
