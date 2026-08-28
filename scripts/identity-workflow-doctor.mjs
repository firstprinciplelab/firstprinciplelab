#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import { bootInstitutionalRuntime } from '../app/Identity/Runtime/InstitutionalRuntime.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, force: true });
const report = {
  healthy: true,
  environment: process.env.NODE_ENV || 'development',
  driver: runtime.driver,
  production: runtime.config.production,
  organization: runtime.config.organization,
  repository: await runtime.repository.diagnostics(),
  hash: runtime.hash.diagnostics(),
  auth: runtime.auth.diagnostics(),
  access: runtime.access.diagnostics(),
  workflowBound: Boolean(runtime.workflow),
  ownerBootstrapAllowed: runtime.config.bootstrap.allowOwnerBootstrap,
  governanceExceptionAllowed: runtime.config.security.allowOwnerGovernanceException,
  projectionSignatureRequired: runtime.config.projections.requireSignature,
};
if (report.production && report.driver === 'memory') report.healthy = false;
if (report.production && (!report.auth.bound || !report.access.bound || !report.hash.bound)) report.healthy = false;
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.healthy) process.exitCode = 1;
