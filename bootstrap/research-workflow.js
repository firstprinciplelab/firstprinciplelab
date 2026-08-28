'use strict';

import researchWorkflowConfig from '#configs/research-workflow.js';
import { getResearchWorkflowRuntime } from '#app/Research/Runtime/ResearchWorkflowRuntime.js';

export default async function bootFirstPrincipleLabResearchWorkflow(options = {}) {
  const app = options.app || options.application || globalThis.app || null;
  const database = options.database
    || safeResolve(app, 'database')
    || safeResolve(app, 'db')
    || safeResolve(app, 'rawmongo')
    || null;
  const events = options.events || safeResolve(app, 'events') || null;
  const runtime = getResearchWorkflowRuntime({
    config: options.config || researchWorkflowConfig,
    database,
    events,
  });
  bindInstance(app, 'research.workflow', runtime);
  bindInstance(app, 'research.workflow.runtime', runtime);
  bindInstance(app, 'research.workflow.engine', runtime.engine);
  bindInstance(app, 'research.workflow.repository', runtime.repository);
  bindInstance(app, 'research.workflow.service', runtime.service);
  return runtime;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}
function bindInstance(app, key, value) {
  if (!app) return false;
  try {
    if (typeof app.instance === 'function') { app.instance(key, value); return true; }
    if (typeof app.singleton === 'function') { app.singleton(key, () => value); return true; }
    if (typeof app.bind === 'function') { app.bind(key, () => value); return true; }
  } catch {}
  return false;
}
