#!/usr/bin/env node
'use strict';

import { getWorkflowRuntime } from '#app/Workflow/WorkflowRuntime.js';
import WorkflowActor from '#app/Workflow/Authorization/WorkflowActor.js';

const runtime = getWorkflowRuntime();
const actor = new WorkflowActor({
  id: 'workflow-doctor',
  name: 'Workflow Doctor',
  organizationId: runtime.config.organizationId,
  roles: ['workflow.administrator'],
  permissions: ['workflow.**', 'publication.**'],
  authenticated: true,
});

const instance = await runtime.service.ensurePublicationInstance(actor);
const workspace = await runtime.service.publicationWorkspace(
  actor,
  instance.subjectId,
);

process.stdout.write(`${JSON.stringify({
  ok: true,
  runtime: runtime.snapshot(),
  instance: {
    id: workspace.instance.id,
    state: workspace.instance.state,
    version: workspace.instance.version,
    subjectId: workspace.instance.subjectId,
    subjectRevision: workspace.instance.subjectRevision,
  },
  openTasks: workspace.tasks.length,
  availableTransitions: workspace.availableTransitions.map((item) => item.id),
  reviews: workspace.snapshot.reviews.length,
  decisions: workspace.snapshot.decisions.length,
  approvals: workspace.snapshot.approvals.length,
  transitions: workspace.snapshot.transitions.length,
  auditHead: workspace.snapshot.audit.at(-1)?.hash || null,
}, null, 2)}\n`);
