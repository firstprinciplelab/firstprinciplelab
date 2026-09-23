'use strict';

import studioConfig from '#configs/studio.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { bootStudioRuntime } from './StudioWorkflowRuntime.js';
import StudioEngagementService from '../Services/StudioEngagementService.js';
import ClientPortalApplicationService from '../Services/ClientPortalApplicationService.js';
import StudioAccessProvisioningService from '../Services/StudioAccessProvisioningService.js';
import StudioCsrf from '../Security/StudioCsrf.js';
import ClientIsolationGuard from '../Security/ClientIsolationGuard.js';
import ClientActionPolicy from '../Authorization/ClientActionPolicy.js';
import ClientPortalAuditProjectionCompiler from './ClientPortalAuditProjectionCompiler.js';

let applicationRuntime = null;

export async function bootFirstPrincipleLabStudio(options = {}) {
  if (applicationRuntime && options.force !== true) return applicationRuntime;

  const institutional = options.institutional || getInstitutionalRuntime();
  const database = options.database || institutional?.bindings?.database || institutional?.database || null;
  const workflow = await bootStudioRuntime({
    ...options,
    database,
    config: { ...studioConfig, ...(options.config || {}) },
  });

  const runtime = {
    ...workflow,
    institutional,
    engagementService: null,
    clientPortal: null,
    accessProvisioning: null,
    clientIsolationGuard: new ClientIsolationGuard(),
    clientActionPolicy: new ClientActionPolicy(),
    clientAuditCompiler: new ClientPortalAuditProjectionCompiler(),
    studioCsrf: new StudioCsrf(
      workflow.config.csrfSecret || 'development-studio-csrf-secret-change-me',
    ),
    clientCsrf: new StudioCsrf(
      workflow.config.clientPortalCsrfSecret || 'development-client-csrf-secret-change-me',
    ),
  };

  runtime.engagementService = new StudioEngagementService(runtime);
  runtime.clientPortal = new ClientPortalApplicationService(runtime);
  runtime.accessProvisioning = new StudioAccessProvisioningService({
    identity: institutional?.identity || institutional?.service || null,
    access: institutional?.access || institutional?.bindings?.access || null,
  });

  applicationRuntime = Object.freeze(runtime);
  return applicationRuntime;
}

export async function getFirstPrincipleLabStudio(options = {}) {
  return bootFirstPrincipleLabStudio(options);
}

export function resetFirstPrincipleLabStudio() {
  applicationRuntime = null;
}
