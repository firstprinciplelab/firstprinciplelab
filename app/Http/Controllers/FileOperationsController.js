'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFileRuntime } from '#app/Files/Runtime/FileRuntime.js';
import { requestInput, param } from '#app/Files/Http/fileRequest.js';

export default class FileOperationsController extends Controller {
  async index(req) {
    const runtime = await getFileRuntime();
    const operations = await runtime.operations.overview();
    return this.viewResult('workspace.studio.files.operations', {
      title: 'Secure File Operations — First Principle Lab',
      actor: req.fileActor,
      operations,
      cleanupCsrf: runtime.csrf.issue({
        purpose: 'file:quarantine.cleanup',
        actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId,
        organizationId: req.fileActor.organizationId,
        resourceId: operations.reconciliation.inventory.fingerprint,
        version: 0,
      }),
    });
  }

  async health(req) {
    const runtime = await getFileRuntime();
    const health = await runtime.operations.healthSnapshot();
    return this.jsonResult({ ok: health.status !== 'UNHEALTHY', health }, health.status === 'UNHEALTHY' ? 503 : 200);
  }

  async deadLetters(req) {
    const runtime = await getFileRuntime();
    const records = await runtime.operations.deadLetters({ limit: 100 });
    return this.viewResult('workspace.studio.files.dead-letters', {
      title: 'File Processing Dead Letters — First Principle Lab',
      actor: req.fileActor,
      records,
    });
  }

  async deadLetter(req) {
    const runtime = await getFileRuntime();
    const record = await runtime.operations.deadLetter(param(req, 'record'));
    return this.viewResult('workspace.studio.files.dead-letter', {
      title: `File Dead Letter ${record.id} — First Principle Lab`,
      actor: req.fileActor,
      record,
      replayCsrf: runtime.csrf.issue({
        purpose: 'file:dead-letter.replay',
        actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId,
        organizationId: req.fileActor.organizationId,
        resourceId: record.id,
        version: 0,
      }),
    });
  }

  async replay(req) {
    const runtime = await getFileRuntime();
    const recordId = param(req, 'record');
    const values = await requestInput(req);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:dead-letter.replay',
      actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId,
      organizationId: req.fileActor.organizationId,
      resourceId: recordId,
      version: 0,
    });
    await runtime.operations.replay({
      id: recordId,
      expectedUpdatedAt: values.expectedUpdatedAt,
      reason: values.reason,
    }, req.fileActor);
    return this.redirectResult('/workspace/studio/file-operations/dead-letters', 303);
  }

  async reconciliation(req) {
    const runtime = await getFileRuntime();
    const report = await runtime.operations.reconciliation();
    const plan = await runtime.operations.planQuarantineCleanup({
      inventory: report.inventory,
    });
    return this.viewResult('workspace.studio.files.reconciliation', {
      title: 'File Storage Reconciliation — First Principle Lab',
      actor: req.fileActor,
      report,
      plan,
      cleanupCsrf: runtime.csrf.issue({
        purpose: 'file:quarantine.cleanup',
        actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId,
        organizationId: req.fileActor.organizationId,
        resourceId: plan.inventoryFingerprint,
        version: 0,
      }),
    });
  }

  async cleanupQuarantine(req) {
    const runtime = await getFileRuntime();
    const values = await requestInput(req);
    const report = await runtime.operations.reconciliation();
    const plan = await runtime.operations.planQuarantineCleanup({ inventory: report.inventory });
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:quarantine.cleanup',
      actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId,
      organizationId: req.fileActor.organizationId,
      resourceId: plan.inventoryFingerprint,
      version: 0,
    });
    if (String(values.apply || '') === 'true' || String(values.apply || '') === '1' || values.apply === 'on') {
      await runtime.operations.applyQuarantineCleanup(plan, req.fileActor, values.reason);
    }
    return this.redirectResult('/workspace/studio/file-operations/reconciliation', 303);
  }
}
