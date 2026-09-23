'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { clientActor } from '../Support/actors.js';

export default class ClientActionIntegrityCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.client-action-integrity',
      title: 'Client action idempotency, audit, outbox, and conflict handling',
      description: 'Executes one bounded commissioning message and verifies durable authority.',
      modes: ['acceptance'],
    });
  }

  async run(context) {
    const { config, studio, runId } = context;
    if (!config.allowMutations) {
      return {
        status: CHECK_STATUS.BLOCKED,
        summary: 'Mutation acceptance requires FPL_STUDIO_COMMISSIONING_ALLOW_MUTATIONS=true.',
      };
    }
    if (!config.clientA.engagementId) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'Client A engagement is not configured.' };
    }
    const actor = context.acceptanceState?.get('clientAActor') || await clientActor(context, config.clientA);
    if (!actor) return { status: CHECK_STATUS.BLOCKED, summary: 'Client A actor is unavailable.' };

    const engagement = await studio.engagementService.getEngagement(config.clientA.engagementId);
    if (engagement.state === 'CANCELLED') {
      return { status: CHECK_STATUS.BLOCKED, summary: 'The configured engagement is cancelled.' };
    }

    const idempotencyKey = `studio-commission-message-${runId}`;
    const request = {
      title: 'Commissioning message',
      body: config.mutationReason,
      expectedVersion: engagement.version,
      idempotencyKey,
      correlationId: runId,
    };
    const first = await studio.clientPortal.performAction(engagement.id, 'message', request, actor);
    const second = await studio.clientPortal.performAction(engagement.id, 'message', request, actor);

    let staleRejected = false;
    try {
      await studio.clientPortal.performAction(engagement.id, 'message', {
        ...request,
        idempotencyKey: `${idempotencyKey}-stale`,
        expectedVersion: engagement.version + 1,
      }, actor);
    } catch (error) {
      staleRejected = ['STUDIO_CONFLICT', 'StudioConflictError'].includes(error.code || error.name);
    }

    const audit = await studio.studioRepository.listAudit(engagement.id, {
      clientOrganizationId: engagement.clientOrganizationId,
      visibility: 'CLIENT',
    });
    const outbox = await studio.studioRepository.listOutbox({
      aggregateId: engagement.id,
      event: 'studio:client-message-created',
    });
    const relevantAudit = audit.filter((item) => item.idempotencyKey === idempotencyKey);
    const relevantOutbox = outbox.filter((item) => item.payload?.recordId === first.record.id);
    const serializedOutbox = JSON.stringify(relevantOutbox);
    const privateBodyLeaked = serializedOutbox.includes(config.mutationReason);

    const ok = first.record.id === second.record.id
      && second.idempotent === true
      && relevantAudit.length === 1
      && relevantOutbox.length === 1
      && !privateBodyLeaked
      && staleRejected;

    return {
      status: ok ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: ok
        ? 'Client mutation is idempotent, audited, privacy-safe, and concurrency-protected.'
        : 'Client mutation integrity failed.',
      evidence: {
        recordId: first.record.id,
        idempotentReplay: second.idempotent === true,
        auditRecords: relevantAudit.length,
        outboxRecords: relevantOutbox.length,
        privateBodyLeaked,
        staleRejected,
      },
    };
  }
}
