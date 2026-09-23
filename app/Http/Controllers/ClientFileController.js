'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { randomUUID } from 'node:crypto';
import { getFileRuntime } from '#app/Files/Runtime/FileRuntime.js';
import { requestInput, param } from '#app/Files/Http/fileRequest.js';

export default class ClientFileController extends Controller {
  async index(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    const items = await runtime.artifacts.listClient(engagementId, req.fileActor);
    return this.viewResult('portal.files.index', {
      title: 'Files and Deliverables — Client Portal', actor: req.fileActor,
      engagementId, items,
    });
  }

  async show(req) {
    const runtime = await getFileRuntime();
    const projection = await runtime.artifacts.show(param(req, 'asset'), req.fileActor, true);
    const workflowVersion = projection.workflow?.instance?.version || projection.version.workflowVersion;
    return this.viewResult('portal.files.show', {
      title: `${projection.asset.title} — Client Portal`, actor: req.fileActor,
      ...projection, workflowVersion,
      downloadCsrf: runtime.csrf.issue({
        purpose: 'file:download-intent', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: projection.asset.id, version: projection.version.recordVersion,
      }),
      acknowledgementCsrf: runtime.csrf.issue({
        purpose: 'file:acknowledge', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: projection.asset.id, version: workflowVersion,
      }),
      idempotencyKey: randomUUID(),
    });
  }

  async downloadIntent(req) {
    const runtime = await getFileRuntime();
    const assetId = param(req, 'asset');
    const values = await requestInput(req);
    const projection = await runtime.artifacts.show(assetId, req.fileActor, true);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:download-intent', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: assetId, version: projection.version.recordVersion,
    });
    const created = await runtime.downloads.createIntent(assetId, req.fileActor, {
      disposition: values.disposition,
    });
    return this.redirectResult(
      `/portal/file-downloads/${encodeURIComponent(created.intent.id)}?token=${encodeURIComponent(created.token)}`,
      303,
    );
  }

  async acknowledge(req) {
    const runtime = await getFileRuntime();
    const assetId = param(req, 'asset');
    const values = await requestInput(req);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:acknowledge', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: assetId, version: values.expectedVersion,
    });
    await runtime.artifacts.acknowledge(assetId, values, req.fileActor);
    return this.redirectResult(`/portal/engagements/${encodeURIComponent(param(req, 'engagement'))}/artifacts/${encodeURIComponent(assetId)}`, 303);
  }
}
