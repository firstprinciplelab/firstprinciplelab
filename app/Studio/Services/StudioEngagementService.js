'use strict';

import { createStudioEngagement } from '../Contracts/StudioEngagement.js';
import { createStudioRecord } from '../Contracts/StudioRecord.js';
import { stableId, nowIso, safeText } from '../Support/canonical.js';
import { StudioNotFoundError, StudioValidationError } from '../Errors/StudioErrors.js';
import { STUDIO_EVENTS } from '../Events/StudioEvents.js';

export class StudioEngagementService {
  constructor(runtime) {
    this.runtime = runtime;
    this.repository = runtime.studioRepository;
  }

  async createEngagement(input, actor) {
    const now = nowIso();
    const engagement = createStudioEngagement({
      ...input,
      id: input.id || stableId('fpl-eng', input.clientOrganizationId, input.title, now),
      organizationId: actor.organizationId,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    });

    return this.repository.transaction(async (repository, session = null) => {
      const created = await repository.createEngagement(engagement, { session });
      await repository.createRecord(createStudioRecord({
        id: stableId('fpl-studio-record', created.id, 'inquiry'),
        engagementId: created.id,
        organizationId: created.organizationId,
        clientOrganizationId: created.clientOrganizationId,
        type: 'INQUIRY',
        title: 'Engagement inquiry',
        body: input.inquiry || input.summary || '',
        visibility: 'INTERNAL',
        createdBy: actor.id,
        createdAt: now,
      }), { session });
      await repository.appendAudit({
        id: stableId('fpl-studio-audit', created.id, 'created'),
        engagementId: created.id,
        action: 'studio.engagement.created',
        actorId: actor.id,
        organizationId: actor.organizationId,
        at: now,
      }, { session });
      await repository.appendOutbox({
        id: stableId('fpl-studio-outbox', created.id, STUDIO_EVENTS.ENGAGEMENT_CREATED),
        event: STUDIO_EVENTS.ENGAGEMENT_CREATED,
        aggregateId: created.id,
        organizationId: actor.organizationId,
        payload: { engagementId: created.id, clientOrganizationId: created.clientOrganizationId },
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: now,
        createdAt: now,
      }, { session });
      return created;
    });
  }

  async getEngagement(id) {
    const engagement = await this.repository.getEngagement(id);
    if (!engagement) throw new StudioNotFoundError();
    return engagement;
  }

  async createRecord(engagementId, input, actor, options = {}) {
    const engagement = await this.getEngagement(engagementId);
    const now = nowIso();
    const record = createStudioRecord({
      ...input,
      id: input.id || stableId('fpl-studio-record', engagementId, input.type, now),
      engagementId,
      organizationId: engagement.organizationId,
      clientOrganizationId: options.clientVisible ? engagement.clientOrganizationId : null,
      visibility: options.clientVisible ? 'CLIENT' : (input.visibility || 'INTERNAL'),
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    });

    const created = await this.repository.createRecord(record);
    if (options.clientVisible) await this.compileClientProjection(engagement.id);
    return created;
  }

  async listForInstitution(organizationId) {
    return this.repository.listInstitutionEngagements(organizationId);
  }

  async listForClient(clientOrganizationId) {
    return this.repository.listClientEngagements(clientOrganizationId);
  }

  async workspace(id) {
    const engagement = await this.getEngagement(id);
    const records = await this.repository.listRecords(id);
    const workflow = engagement.workflowInstanceId && this.runtime.workflowRepository?.getInstance
      ? await this.runtime.workflowRepository.getInstance(engagement.workflowInstanceId)
      : null;
    return this.runtime.internalProjectionCompiler.compile({ engagement, records, workflow });
  }

  async compileClientProjection(id) {
    const engagement = await this.getEngagement(id);
    const [records, audit] = await Promise.all([
      this.repository.listRecords(id, {
        clientOrganizationId: engagement.clientOrganizationId,
      }),
      this.repository.listAudit(id, {
        clientOrganizationId: engagement.clientOrganizationId,
        visibility: 'CLIENT',
      }),
    ]);
    const projection = this.runtime.clientProjectionCompiler.compile({
      engagement,
      records,
      audit,
      historyLimit: this.runtime.config.clientHistoryLimit,
    });
    await this.repository.saveClientProjection(projection);
    return projection;
  }

  async transition(engagementId, transitionId, command, actor) {
    const engagement = await this.getEngagement(engagementId);
    const transition = this.runtime.definition.transitions.find((item) => item.id === transitionId);
    if (!transition) throw new StudioValidationError('Unknown Studio transition.');

    this.runtime.policy.assert(actor, transition, engagement);
    await this.runtime.requirements.assert({ transition, engagement });

    const engine = this.runtime.engine;
    const payload = {
      instanceId: engagement.workflowInstanceId || command.instanceId,
      transitionId,
      expectedVersion: Number(command.expectedVersion),
      idempotencyKey: command.idempotencyKey,
      actor,
      reason: safeText(command.reason, 3000),
      subject: engagement,
      metadata: command.metadata || {},
    };

    let result;
    for (const method of ['transition', 'execute', 'executeTransition', 'apply']) {
      if (typeof engine?.[method] === 'function') {
        result = await engine[method](payload);
        break;
      }
    }
    if (!result) {
      throw new StudioValidationError(
        'The shared First Principle Lab WorkflowEngine does not expose a supported transition method.',
      );
    }

    const next = await this.repository.updateEngagement(
      engagement.id,
      engagement.version,
      {
        state: result.state || result.instance?.state || transition.to,
        workflowInstanceId: result.instanceId || result.instance?.id || engagement.workflowInstanceId,
      },
    );

    await this.compileClientProjection(next.id);
    return Object.freeze({ engagement: next, workflow: result });
  }
}

export default StudioEngagementService;
