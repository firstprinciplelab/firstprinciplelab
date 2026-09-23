'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { randomUUID } from 'node:crypto';
import { getFileRuntime } from '#app/Files/Runtime/FileRuntime.js';
import { requestInput, param } from '#app/Files/Http/fileRequest.js';

export default class StudioFileController extends Controller {
  async index(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    const items = await runtime.artifacts.listInternal(engagementId, req.fileActor);
    return this.viewResult('workspace.studio.files.index', {
      title: 'Studio Files and Deliverables — First Principle Lab',
      actor: req.fileActor, engagementId, items,
    });
  }

  async create(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    return this.viewResult('workspace.studio.files.create', {
      title: 'Create File Upload Intent — First Principle Lab',
      actor: req.fileActor,
      engagementId,
      csrf: runtime.csrf.issue({
        purpose: 'file:intent.create', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: engagementId, version: 0,
      }),
    });
  }

  async createIntent(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    const values = await requestInput(req);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:intent.create', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: engagementId, version: 0,
    });
    const intent = await runtime.uploads.createIntent({
      engagementId,
      assetId: values.assetId || null,
      supersedesVersionId: values.supersedesVersionId || null,
      kind: values.kind,
      title: values.title,
      description: values.description,
      originalName: values.originalName,
      declaredMimeType: values.declaredMimeType,
      expectedBytes: values.expectedBytes || null,
      classification: values.classification,
      retentionUntil: values.retentionUntil || null,
    }, req.fileActor);
    return this.viewResult('workspace.studio.files.upload', {
      title: 'Upload File Content — First Principle Lab',
      actor: req.fileActor,
      engagementId,
      asset: intent.asset,
      version: intent.version,
      uploadToken: intent.uploadToken,
    });
  }

  async upload(req) {
    const runtime = await getFileRuntime();
    try {
      const result = await runtime.uploads.completeUpload(
        req.fileUploadContext,
        req.files?.[0] || null,
        req.fileActor,
      );
      return this.redirectResult(`/workspace/studio/artifacts/${encodeURIComponent(result.asset.id)}`, 303);
    } catch (error) {
      await runtime.uploads.releaseUpload(req.fileUploadContext).catch(() => {});
      throw error;
    }
  }

  async show(req) {
    const runtime = await getFileRuntime();
    const projection = await runtime.artifacts.show(param(req, 'asset'), req.fileActor, false);
    const workflowVersion = projection.workflow?.instance?.version || projection.version.workflowVersion;
    return this.viewResult('workspace.studio.files.show', {
      title: `${projection.asset.title} — Studio File`,
      actor: req.fileActor,
      ...projection,
      workflowVersion,
      transitionCsrf: runtime.csrf.issue({
        purpose: 'file:transition', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: projection.asset.id, version: workflowVersion,
      }),
      downloadCsrf: runtime.csrf.issue({
        purpose: 'file:download-intent', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: projection.asset.id, version: projection.version.recordVersion,
      }),
      idempotencyKey: randomUUID(),
    });
  }

  async transition(req) {
    const runtime = await getFileRuntime();
    const assetId = param(req, 'asset');
    const transitionId = param(req, 'transition');
    const values = await requestInput(req);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:transition', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: assetId, version: values.expectedVersion,
    });
    if (transitionId === 'approve_internal_review') {
      await runtime.artifacts.approveInternalReview(assetId, values, req.fileActor);
    } else if (transitionId === 'publish_to_client') {
      await runtime.artifacts.publishToClient(assetId, values, req.fileActor);
    } else {
      await runtime.artifacts.transition(assetId, transitionId, values, req.fileActor);
    }
    return this.redirectResult(`/workspace/studio/artifacts/${encodeURIComponent(assetId)}`, 303);
  }

  async downloadIntent(req) {
    const runtime = await getFileRuntime();
    const assetId = param(req, 'asset');
    const values = await requestInput(req);
    const projection = await runtime.artifacts.show(assetId, req.fileActor, false);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:download-intent', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: assetId, version: projection.version.recordVersion,
    });
    const created = await runtime.downloads.createIntent(assetId, req.fileActor, {
      disposition: values.disposition,
    });
    return this.redirectResult(
      `/workspace/studio/file-downloads/${encodeURIComponent(created.intent.id)}?token=${encodeURIComponent(created.token)}`,
      303,
    );
  }
}
