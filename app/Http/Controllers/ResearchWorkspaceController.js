'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getResearchWorkflowRuntime } from '#app/Research/Runtime/ResearchWorkflowRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import { requestParam } from '#app/Workflow/Http/workflowRequest.js';
import { workflowHttpStatus, WorkflowNotFoundError } from '#app/Workflow/Errors/WorkflowErrors.js';

const SECTIONS = Object.freeze([
  'overview',
  'question',
  'evidence',
  'finding',
  'reviews',
  'requirements',
  'workflow',
  'history',
]);

export default class ResearchWorkspaceController extends Controller {
  async index(req) {
    try {
      const runtime = getResearchWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);
      return this.viewResult('workspace.research.index', {
        title: 'Research Workspace — First Principle Lab',
        description: 'Governed First Principle Lab research operations.',
        bodyClass: 'fpl-workspace-page fpl-research-workspace',
        robots: 'noindex, nofollow', actor, queue, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async workQueue(req) {
    try {
      const runtime = getResearchWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const queue = await runtime.service.workQueue(actor);
      return this.viewResult('workspace.research.work-queue', {
        title: 'Research Work Queue — First Principle Lab',
        description: 'Role-aware research tasks and finding-verification instances.',
        bodyClass: 'fpl-workspace-page fpl-research-workspace',
        robots: 'noindex, nofollow', actor, queue, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async project(req) { return await this.projectSection(req, 'overview'); }
  async section(req) {
    return await this.projectSection(req, String(requestParam(req, 'section', 'overview')));
  }

  async projectSection(req, requestedSection) {
    try {
      const section = SECTIONS.includes(requestedSection) ? requestedSection : 'overview';
      const runtime = getResearchWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const projectId = String(requestParam(req, 'record', runtime.config.workspace.defaultProjectId));
      const workspace = await runtime.service.researchWorkspace(actor, runtime.config.workspace.defaultFindingId);
      if (workspace.subject.projectId !== projectId) {
        throw new WorkflowNotFoundError(`Research project '${projectId}' was not found.`);
      }
      return this.viewResult('workspace.research.projects.show', {
        title: `${workspace.subject.project?.title || workspace.subject.title} — Research Workspace`,
        description: 'Review questions, evidence, findings, requirements, decisions, and workflow history.',
        bodyClass: 'fpl-workspace-page fpl-research-workspace',
        robots: 'noindex, nofollow', actor, workspace, section, sections: SECTIONS, runtime: runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  errorResult(error) {
    const status = workflowHttpStatus(error);
    const supported = new Set([401, 403, 404, 409, 419, 422]);
    const selected = supported.has(status) ? status : 500;
    return this.viewResult(`workspace.errors.${selected}`, {
      title: `${selected} — Research Workflow`,
      description: error?.message || 'The research workflow request could not be completed.',
      bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
      robots: 'noindex, nofollow',
      error: {
        name: error?.name || 'WorkflowError',
        code: error?.code || 'RESEARCH_WORKFLOW_ERROR',
        message: error?.message || 'The research workflow request could not be completed.',
        details: error?.details || {},
      },
    }, selected);
  }
}
