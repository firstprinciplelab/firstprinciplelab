'use strict';

import bootFirstPrincipleLabWorkflow from './workflow.js';
import bootFirstPrincipleLabResearchWorkflow from './research-workflow.js';
import bootFirstPrincipleLabRawNodeReleaseWorkflow from './rawnode-release-workflow.js';
import bootFirstPrincipleLabNotifications from './notifications.js';
import bootFirstPrincipleLabOnboarding from './institutional-onboarding.js';
import { bootInstitutionalRuntime, setInstitutionalWorkflow } from '../app/Identity/Runtime/InstitutionalRuntime.js';

export default async function bootFirstPrincipleLabInstitutionalRuntime(options = {}) {
  const institutional = await bootInstitutionalRuntime(options);
  const database = options.database ?? institutional.bindings.database;
  const workflow = options.workflow ?? await bootFirstPrincipleLabWorkflow({ ...options, database });
  const researchWorkflow = options.researchWorkflow ?? await bootFirstPrincipleLabResearchWorkflow({ ...options, database });
  const rawNodeReleaseWorkflow = options.rawNodeReleaseWorkflow
    ?? await bootFirstPrincipleLabRawNodeReleaseWorkflow({ ...options, database });
  setInstitutionalWorkflow(workflow);
  const notifications = options.notifications ?? await bootFirstPrincipleLabNotifications({
    ...options,
    database,
    institutional: await bootInstitutionalRuntime(),
    publication: workflow,
    research: researchWorkflow,
    rawnode: rawNodeReleaseWorkflow,
    startWorker: options.startNotificationWorker === true,
  });
  const onboarding = options.onboarding ?? await bootFirstPrincipleLabOnboarding({
    ...options,
    database,
    institutional: await bootInstitutionalRuntime(),
    notifications,
  });
  return {
    institutional: await bootInstitutionalRuntime(),
    workflow,
    researchWorkflow,
    rawNodeReleaseWorkflow,
    notifications,
    onboarding,
  };
}
