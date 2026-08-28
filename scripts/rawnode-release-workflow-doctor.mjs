#!/usr/bin/env node
'use strict';

import { getRawNodeReleaseWorkflowRuntime } from '../app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseWorkflowRuntime.js';
import { resolveWorkflowActor } from '../app/Workflow/Authorization/WorkflowActor.js';

const runtime = getRawNodeReleaseWorkflowRuntime();
const actor = await resolveWorkflowActor({}, runtime.config);
let workspace = null;
let error = null;
try { workspace = await runtime.service.releaseWorkspace(actor, runtime.config.workspace.defaultRelease); }
catch (cause) { error = { name: cause.name, code: cause.code || null, message: cause.message }; }

process.stdout.write(`${JSON.stringify({
  ok: !error,
  runtime: runtime.snapshot(),
  actor: actor.toJSON(),
  instance: workspace?.instance || null,
  subject: workspace ? {
    id: workspace.subject.id,
    version: workspace.subject.version,
    sourceRevisionFrozen: workspace.subject.sourceRevisionFrozen,
    scopeStatus: workspace.subject.scopeStatus,
    approvedBenchmarkResults: workspace.subject.benchmarkResultIds.length,
    approvedProductionValidations: workspace.subject.approvedProductionValidationIds.length,
    rollbackDocumented: workspace.subject.rollbackDocumented,
    approvalReady: workspace.subject.approvalReady,
  } : null,
  transitions: workspace?.transitionControls?.map((entry) => ({
    id: entry.transition.id,
    ready: entry.ready,
    failures: entry.failures,
  })) || [],
  error,
}, null, 2)}\n`);

if (error) process.exitCode = 1;
