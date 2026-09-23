'use strict';

import ClientIsolationGuard from '../Security/ClientIsolationGuard.js';
import { createStudioRecord } from '../Contracts/StudioRecord.js';
import { stableId, nowIso, safeText } from '../Support/canonical.js';
import { StudioConflictError, StudioValidationError } from '../Errors/StudioErrors.js';
import ClientActionPolicy from '../Authorization/ClientActionPolicy.js';

const ACTION_TYPES = Object.freeze({
  message: 'CLIENT_MESSAGE',
  review: 'CLIENT_REVIEW',
  approval: 'CLIENT_APPROVAL',
  support: 'SUPPORT_CASE',
});

const ACTION_EVENTS = Object.freeze({
  message: 'studio:client-message-created',
  review: 'studio:client-review-recorded',
  approval: 'studio:client-approval-recorded',
  support: 'studio:support-case-created',
});

const ACTION_AUDIT = Object.freeze({
  message: 'studio.client.message.created',
  review: 'studio.client.review.recorded',
  approval: 'studio.client.approval.recorded',
  support: 'studio.client.support.created',
});

function assertIdempotentRecord(record, context) {
  if (!record) return;
  if (
    record.engagementId !== context.engagement.id
    || record.clientOrganizationId !== context.engagement.clientOrganizationId
    || record.createdBy !== context.actor.id
    || record.data?.action !== context.action
    || record.data?.idempotencyKey !== context.idempotencyKey
  ) {
    throw new StudioConflictError('The idempotency key is already bound to another client action.');
  }
}

export class ClientPortalApplicationService {
  constructor(runtime) {
    this.runtime = runtime;
    this.repository = runtime.studioRepository;
    this.guard = runtime.clientIsolationGuard || new ClientIsolationGuard();
    this.policy = runtime.clientActionPolicy || new ClientActionPolicy();
  }

  async list(actor) {
    const engagements = await this.repository.listClientEngagements(actor.organizationId);
    return engagements.map((engagement) => {
      this.guard.assertActor(actor, engagement);
      return {
        id: engagement.id,
        title: engagement.title,
        summary: engagement.summary,
        state: engagement.state,
        version: engagement.version,
        updatedAt: engagement.updatedAt,
      };
    });
  }

  async show(engagementId, actor) {
    const engagement = await this.repository.getEngagement(engagementId);
    if (!engagement) this.guard.assertActor(actor, { clientOrganizationId: '__missing__' });
    this.guard.assertActor(actor, engagement);

    const [records, audit] = await Promise.all([
      this.repository.listRecords(engagementId, {
        clientOrganizationId: actor.organizationId,
      }),
      this.repository.listAudit(engagementId, {
        clientOrganizationId: actor.organizationId,
        visibility: 'CLIENT',
      }),
    ]);

    const projection = this.runtime.clientProjectionCompiler.compile({
      engagement,
      records,
      audit,
      actor,
      historyLimit: this.runtime.config.clientHistoryLimit,
    });
    this.guard.assertProjection(projection);

    const stored = await this.repository.getClientProjection(engagementId);
    if (!stored || stored.fingerprint !== projection.fingerprint) {
      await this.repository.saveClientProjection(projection);
    }
    return projection;
  }

  async performAction(engagementId, action, input, actor) {
    const engagement = await this.repository.getEngagement(engagementId);
    if (!engagement) this.guard.assertActor(actor, { clientOrganizationId: '__missing__' });
    this.guard.assertActor(actor, engagement);

    const normalizedAction = String(action || '').trim().toLowerCase();
    const type = ACTION_TYPES[normalizedAction];
    if (!type) throw new StudioValidationError('Unsupported Client Portal action.');

    const idempotencyKey = String(input.idempotencyKey || '').trim();
    const expectedVersion = Number(input.expectedVersion);
    const recordId = stableId(
      'fpl-client-record',
      engagement.id,
      engagement.clientOrganizationId,
      actor.id,
      normalizedAction,
      idempotencyKey,
    );

    const existing = await this.repository.getRecord(recordId);
    if (existing) {
      assertIdempotentRecord(existing, {
        engagement, actor, action: normalizedAction, idempotencyKey,
      });
      return this.resumeExistingAction(existing, engagement, normalizedAction, input, actor);
    }

    const definition = this.policy.assert({
      action: normalizedAction,
      engagement,
      actor,
      expectedVersion,
      idempotencyKey,
      input,
    });

    const now = nowIso();
    const status = normalizedAction === 'approval' && definition.decision === 'APPROVED'
      ? 'RECORDED'
      : 'COMMITTED';
    const record = createStudioRecord({
      id: recordId,
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      type,
      title: safeText(input.title || normalizedAction, 500),
      body: safeText(input.body || input.message || input.reason || '', this.runtime.config.clientActionMaxBody),
      status,
      visibility: 'CLIENT',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
      data: {
        action: normalizedAction,
        decision: definition.decision,
        deliverableId: input.deliverableId || null,
        milestoneId: input.milestoneId || null,
        expectedVersion,
        idempotencyKey,
        workflowTransition: normalizedAction === 'approval' && definition.decision === 'APPROVED'
          ? 'client_approve'
          : null,
      },
    });

    const audit = {
      id: stableId('fpl-studio-audit', engagement.id, normalizedAction, idempotencyKey),
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      actorId: actor.id,
      action: ACTION_AUDIT[normalizedAction],
      summary: `${type.replaceAll('_', ' ').toLowerCase()} recorded`,
      status,
      visibility: 'CLIENT',
      engagementVersion: engagement.version,
      recordId,
      idempotencyKey,
      at: now,
    };

    const outbox = {
      id: stableId('fpl-studio-outbox', engagement.id, normalizedAction, idempotencyKey),
      event: ACTION_EVENTS[normalizedAction],
      aggregateType: 'studio-engagement',
      aggregateId: engagement.id,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      correlationId: input.correlationId || null,
      payload: {
        engagementId: engagement.id,
        clientOrganizationId: engagement.clientOrganizationId,
        recordId,
        action: normalizedAction,
        decision: definition.decision,
      },
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.repository.transaction(async (repository, session = null) => {
      const savedRecord = await repository.createRecord(record, { session });
      const savedAudit = await repository.appendAudit(audit, { session });
      const savedOutbox = await repository.appendOutbox(outbox, { session });
      return { record: savedRecord, audit: savedAudit, outbox: savedOutbox };
    });

    if (normalizedAction === 'approval' && definition.decision === 'APPROVED') {
      return this.commitApproval(created.record, engagement, input, actor);
    }

    const projection = await this.rebuildProjection(engagement, actor);
    return Object.freeze({ ...created, engagement, projection, idempotent: false });
  }

  async resumeExistingAction(record, engagement, action, input, actor) {
    if (record.status === 'COMMITTED') {
      const projection = await this.rebuildProjection(engagement, actor);
      return Object.freeze({ record, engagement, projection, idempotent: true });
    }

    if (action === 'approval' && record.data?.decision === 'APPROVED') {
      return this.commitApproval(record, engagement, {
        ...input,
        expectedVersion: record.data.expectedVersion,
        idempotencyKey: record.data.idempotencyKey,
      }, actor, true);
    }

    throw new StudioConflictError('An incomplete client action requires operator reconciliation.');
  }

  async commitApproval(record, engagement, input, actor, idempotent = false) {
    let transitionResult = null;
    let current = engagement;

    if (engagement.state === 'CLIENT_REVIEW') {
      transitionResult = await this.runtime.engagementService.transition(
        engagement.id,
        'client_approve',
        {
          expectedVersion: Number(input.expectedVersion),
          idempotencyKey: `client-approval:${input.idempotencyKey}`,
          reason: input.reason || input.body || 'Client approval recorded.',
          metadata: { recordId: record.id, clientOrganizationId: actor.organizationId },
        },
        actor,
      );
      current = transitionResult.engagement;
    } else if (engagement.state !== 'PRODUCTION_APPROVAL') {
      throw new StudioConflictError(
        `Recorded client approval cannot be reconciled from state [${engagement.state}].`,
      );
    }

    const committed = record.status === 'COMMITTED'
      ? record
      : await this.repository.updateRecord(record.id, record.version, {
        status: 'COMMITTED',
        data: {
          ...record.data,
          workflowTransitionStatus: 'COMMITTED',
          resultingEngagementVersion: current.version,
          resultingEngagementState: current.state,
        },
      });

    await this.repository.appendAudit({
      id: stableId('fpl-studio-audit', engagement.id, 'approval-workflow', input.idempotencyKey),
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      actorId: actor.id,
      action: 'studio.client.approval.workflow-committed',
      summary: 'Client approval advanced the governed Studio workflow.',
      status: 'COMMITTED',
      visibility: 'CLIENT',
      engagementVersion: current.version,
      recordId: record.id,
      idempotencyKey: input.idempotencyKey,
      at: nowIso(),
    });

    const projection = await this.rebuildProjection(current, actor);
    return Object.freeze({
      record: committed,
      engagement: current,
      projection,
      workflow: transitionResult,
      idempotent,
    });
  }

  async rebuildProjection(engagement, actor = null) {
    const [records, audit] = await Promise.all([
      this.repository.listRecords(engagement.id, {
        clientOrganizationId: engagement.clientOrganizationId,
      }),
      this.repository.listAudit(engagement.id, {
        clientOrganizationId: engagement.clientOrganizationId,
        visibility: 'CLIENT',
      }),
    ]);
    const projection = this.runtime.clientProjectionCompiler.compile({
      engagement,
      records,
      audit,
      actor,
      historyLimit: this.runtime.config.clientHistoryLimit,
    });
    await this.repository.saveClientProjection(projection);
    return projection;
  }
}

export default ClientPortalApplicationService;
