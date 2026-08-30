

'use strict';

import path from 'node:path';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const bool = (name, fallback = false) => process.env[name] == null ? fallback : TRUE.has(String(process.env[name]).trim().toLowerCase());
const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};
const text = (name, fallback = '') => String(process.env[name] || fallback).trim();
const csv = (name, fallback = []) => text(name) ? text(name).split(',').map((value) => value.trim()).filter(Boolean) : [...fallback];

const root = path.resolve(text('FPL_MULTI_ACTOR_ROOT', process.cwd()));
const environment = text('APP_ENV', text('NODE_ENV', 'development')).toLowerCase();
const production = ['production', 'prod'].includes(environment);
const mode = text('FPL_MULTI_ACTOR_MODE', 'preflight').toLowerCase();
if (!['preflight', 'acceptance', 'offboarding'].includes(mode)) throw new Error(`Unsupported multi-actor commissioning mode '${mode}'.`);

export default Object.freeze({
  mode,
  environment,
  production,
  root,
  contextModule: text('FPL_MULTI_ACTOR_CONTEXT_MODULE', './bootstrap/multi-actor-commissioning-context.js'),
  reportDirectory: path.resolve(root, text('FPL_MULTI_ACTOR_REPORT_DIRECTORY', 'storage/commissioning/multi-actor')),
  timeoutMs: int('FPL_MULTI_ACTOR_TIMEOUT_MS', 60_000, 1_000, 30 * 60_000),
  failFast: bool('FPL_MULTI_ACTOR_FAIL_FAST', false),
  allowOffboarding: bool('FPL_MULTI_ACTOR_ALLOW_OFFBOARDING', false),
  allowProvision: bool('FPL_MULTI_ACTOR_ALLOW_PROVISION', false),
  baseUrl: text('FPL_MULTI_ACTOR_BASE_URL', 'http://localhost:3000'),
  organizationId: text('FPL_MULTI_ACTOR_ORGANIZATION_ID', text('FPL_ORGANIZATION_ID', 'fpl-main')),
  owner: Object.freeze({ email: text('FPL_MULTI_ACTOR_OWNER_EMAIL') }),
  reviewer: Object.freeze({
    email: text('FPL_MULTI_ACTOR_REVIEWER_EMAIL'),
    name: text('FPL_MULTI_ACTOR_REVIEWER_NAME', 'Commissioning Reviewer'),
    roles: Object.freeze(csv('FPL_MULTI_ACTOR_REVIEWER_ROLES', ['reviewer'])),
  }),
  outsider: Object.freeze({ email: text('FPL_MULTI_ACTOR_OUTSIDER_EMAIL') }),
  factors: Object.freeze({
    requirePasskey: bool('FPL_MULTI_ACTOR_REQUIRE_PASSKEY', production),
    requireMfa: bool('FPL_MULTI_ACTOR_REQUIRE_MFA', production),
  }),
  target: Object.freeze({
    domain: text('FPL_MULTI_ACTOR_DOMAIN', 'publication'),
    workflowInstanceId: text('FPL_MULTI_ACTOR_WORKFLOW_INSTANCE'),
    subjectId: text('FPL_MULTI_ACTOR_SUBJECT_ID'),
    subjectRevision: text('FPL_MULTI_ACTOR_SUBJECT_REVISION'),
    reviewRole: text('FPL_MULTI_ACTOR_REVIEW_ROLE'),
    transition: text('FPL_MULTI_ACTOR_TRANSITION'),
  }),
});
