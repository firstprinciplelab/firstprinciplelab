'use strict';

import ClientIsolationGuard from '../Security/ClientIsolationGuard.js';
import { createStudioRecord } from '../Contracts/StudioRecord.js';
import { stableId, nowIso, safeText } from '../Support/canonical.js';
import { StudioValidationError } from '../Errors/StudioErrors.js';

export class ClientPortalApplicationService {
  constructor(runtime) {
    this.runtime = runtime;
    this.repository = runtime.studioRepository;
    this.guard = new ClientIsolationGuard();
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

    const projection = await this.repository.getClientProjection(engagementId)
      || await this.runtime.clientProjectionCompiler.compile({
        engagement,
        records: await this.repository.listRecords(engagementId, {
          clientOrganizationId: actor.organizationId,
        }),
        actor,
      });
    this.guard.assertProjection(projection);
    return projection;
  }

  async createClientRecord(engagementId, input, actor) {
    const engagement = await this.repository.getEngagement(engagementId);
    if (!engagement) this.guard.assertActor(actor, { clientOrganizationId: '__missing__' });
    this.guard.assertActor(actor, engagement);

    const allowed = new Set(['CLIENT_MESSAGE', 'CLIENT_REVIEW', 'CLIENT_APPROVAL', 'SUPPORT_CASE']);
    if (!allowed.has(input.type)) throw new StudioValidationError('Unsupported client record type.');

    const now = nowIso();
    const record = createStudioRecord({
      id: stableId('fpl-client-record', engagementId, input.type, actor.id, now),
      engagementId,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      type: input.type,
      title: safeText(input.title, 500),
      body: safeText(input.body, 10000),
      status: input.status || 'ACTIVE',
      visibility: 'CLIENT',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
      data: input.data || {},
    });
    await this.repository.createRecord(record);

    const records = await this.repository.listRecords(engagementId, {
      clientOrganizationId: actor.organizationId,
    });
    const projection = this.runtime.clientProjectionCompiler.compile({ engagement, records, actor });
    await this.repository.saveClientProjection(projection);
    return record;
  }
}

export default ClientPortalApplicationService;
