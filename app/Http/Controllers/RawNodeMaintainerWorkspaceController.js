'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getRawNodeReleaseWorkflowRuntime } from '#app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseWorkflowRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import { requestParam } from '#app/Workflow/Http/workflowRequest.js';
import { workflowHttpStatus } from '#app/Workflow/Errors/WorkflowErrors.js';

const SECTIONS = Object.freeze([
  'overview',
  'scope',
  'compatibility',
  'security',
  'correctness',
  'benchmarks',
  'production-validation',
  'rollback',
  'reviews',
  'requirements',
  'workflow',
  'history',
]);

export default class RawNodeMaintainerWorkspaceController extends Controller {
  async index(req) {
    try {
      const runtime = getRawNodeReleaseWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);
      const workspace = await runtime.service.releaseWorkspace(actor, runtime.config.workspace.defaultRelease);
      return this.viewResult('workspace.rawnode.index', {
        title: 'RawNode Maintainer Workspace — First Principle Lab',
        description: 'Governed RawNode release, benchmark, and production-validation operations.',
        bodyClass: 'fpl-workspace-page fpl-rawnode-maintainer-workspace',
        robots: 'noindex, nofollow', actor, queue, workspace, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async workQueue(req) {
    try {
      const runtime = getRawNodeReleaseWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);
      return this.viewResult('workspace.rawnode.work-queue', {
        title: 'RawNode Release Work Queue — First Principle Lab',
        description: 'Role-aware RawNode release evidence and approval work.',
        bodyClass: 'fpl-workspace-page fpl-rawnode-maintainer-workspace',
        robots: 'noindex, nofollow', actor, queue, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async release(req) { return await this.releaseSection(req, 'overview'); }
  async section(req) {
    return await this.releaseSection(req, String(requestParam(req, 'section', 'overview')));
  }

  async releaseSection(req, requestedSection) {
    try {
      const section = SECTIONS.includes(requestedSection) ? requestedSection : 'overview';
      const runtime = getRawNodeReleaseWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const record = String(requestParam(req, 'record', runtime.config.workspace.defaultRelease));
      const workspace = await runtime.service.releaseWorkspace(actor, record);
      return this.viewResult('workspace.rawnode.releases.show', {
        title: `${workspace.subject.title} — RawNode Maintainer Workspace`,
        description: 'Review release scope, compatibility, security, correctness, benchmark evidence, production validation, rollback, and authority history.',
        bodyClass: 'fpl-workspace-page fpl-rawnode-maintainer-workspace',
        robots: 'noindex, nofollow', actor, workspace, section, sections: SECTIONS, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  errorResult(error) {
    const status = workflowHttpStatus(error);
    const supported = new Set([401, 403, 404, 409, 419, 422]);
    const selected = supported.has(status) ? status : 500;
    return this.viewResult(`workspace.errors.${selected}`, {
      title: `${selected} — RawNode Release Workflow`,
      description: error?.message || 'The RawNode release workflow request could not be completed.',
      bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
      robots: 'noindex, nofollow',
      error: {
        name: error?.name || 'WorkflowError',
        code: error?.code || 'RAWNODE_RELEASE_WORKFLOW_ERROR',
        message: error?.message || 'The RawNode release workflow request could not be completed.',
        details: error?.details || {},
      },
    }, selected);
  }
}
