'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getWorkflowRuntime } from '#app/Workflow/WorkflowRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import {
  requestParam,
} from '#app/Workflow/Http/workflowRequest.js';
import {
  WorkflowNotFoundError,
  workflowHttpStatus,
} from '#app/Workflow/Errors/WorkflowErrors.js';

const SECTIONS = Object.freeze([
  'overview',
  'evidence',
  'reviews',
  'requirements',
  'decisions',
  'workflow',
  'history',
]);

export default class WorkspaceController extends Controller {
  async index(req) {
    try {
      const runtime = getWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);

      return this.viewResult('workspace.index', {
        title: 'Workspace — First Principle Lab',
        description: 'First Principle Lab authenticated operational workspace.',
        bodyClass: 'fpl-workspace-page',
        robots: 'noindex, nofollow',
        actor,
        queue,
        runtime: runtime.snapshot(),
      });
    } catch (error) {
      return this.errorResult(error);
    }
  }

  async workQueue(req) {
    try {
      const runtime = getWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);

      return this.viewResult('workspace.work-queue', {
        title: 'Work Queue — First Principle Lab',
        description: 'Role-aware First Principle Lab publication workflow tasks.',
        bodyClass: 'fpl-workspace-page',
        robots: 'noindex, nofollow',
        actor,
        queue,
        runtime: runtime.snapshot(),
      });
    } catch (error) {
      return this.errorResult(error);
    }
  }

  async publication(req) {
    return await this.publicationSection(req, 'overview');
  }

  async section(req) {
    return await this.publicationSection(
      req,
      String(requestParam(req, 'section', 'overview')),
    );
  }

  async publicationSection(req, requestedSection) {
    try {
      const section = SECTIONS.includes(requestedSection)
        ? requestedSection
        : 'overview';
      const runtime = getWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const subjectId = String(
        requestParam(
          req,
          'record',
          runtime.config.workspace?.defaultSubjectId || 'fpl-tr-2026-001',
        ),
      );
      const workspace = await runtime.service.publicationWorkspace(
        actor,
        subjectId,
      );

      return this.viewResult('workspace.publications.show', {
        title: `${workspace.subject.title} — Publication Review Workspace`,
        description: 'Review evidence, requirements, decisions, workflow state, and audit history.',
        bodyClass: 'fpl-workspace-page',
        robots: 'noindex, nofollow',
        actor,
        workspace,
        section,
        sections: SECTIONS,
        runtime: runtime.snapshot(),
      });
    } catch (error) {
      return this.errorResult(error);
    }
  }

  errorResult(error) {
    const status = workflowHttpStatus(error);
    const supported = new Set([401, 403, 404, 409, 419, 422]);
    const selected = supported.has(status) ? status : 500;

    return this.viewResult(`workspace.errors.${selected}`, {
      title: `${selected} — Workflow`,
      description: error?.message || 'The workflow request could not be completed.',
      bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
      robots: 'noindex, nofollow',
      error: {
        name: error?.name || 'WorkflowError',
        code: error?.code || 'WORKFLOW_ERROR',
        message: error?.message || 'The workflow request could not be completed.',
        details: error?.details || {},
      },
    }, selected);
  }
}
