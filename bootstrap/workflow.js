'use strict';

import workflowConfig from '#configs/workflow.js';
import { getWorkflowRuntime } from '#app/Workflow/WorkflowRuntime.js';

export default async function bootFirstPrincipleLabWorkflow(options = {}) {
  const app = options.app || options.application || globalThis.app || null;
  const database =
    options.database
    || safeResolve(app, 'database')
    || safeResolve(app, 'db')
    || safeResolve(app, 'rawmongo')
    || null;
  const events =
    options.events
    || safeResolve(app, 'events')
    || null;

  const runtime = getWorkflowRuntime({
    config: options.config || workflowConfig,
    database,
    events,
  });

  bindInstance(app, 'workflow', runtime);
  bindInstance(app, 'workflow.runtime', runtime);
  bindInstance(app, 'workflow.engine', runtime.engine);
  bindInstance(app, 'workflow.repository', runtime.repository);
  bindInstance(app, 'workflow.service', runtime.service);

  return runtime;
}

function safeResolve(app, key) {
  try {
    return app?.resolve?.(key)
      ?? app?.container?.resolve?.(key)
      ?? null;
  } catch {
    return null;
  }
}

function bindInstance(app, key, value) {
  if (!app) return false;
  try {
    if (typeof app.instance === 'function') {
      app.instance(key, value);
      return true;
    }
    if (typeof app.singleton === 'function') {
      app.singleton(key, () => value);
      return true;
    }
    if (typeof app.bind === 'function') {
      app.bind(key, () => value);
      return true;
    }
  } catch {}
  return false;
}
