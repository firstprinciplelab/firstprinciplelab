#!/usr/bin/env node
'use strict';

import config from '../config/multi-actor-commissioning.js';
import createContext from '../bootstrap/multi-actor-commissioning-context.js';

const context = await createContext();
const [onboarding, identity, passkeys, mfa] = await Promise.all([
  context.onboarding.repository.diagnostics(),
  context.onboarding.identity.repository.diagnostics(),
  context.onboarding.passkeys.health(),
  context.onboarding.mfa.health(),
]);
process.stdout.write(`${JSON.stringify({
  ok: true, mode: config.mode, environment: config.environment,
  onboardingDriver: context.onboarding.driver,
  onboarding, identity, passkeys, mfa,
  reviewerConfigured: Boolean(config.reviewer.email),
  targetConfigured: Boolean(config.target.workflowInstanceId && config.target.subjectRevision && config.target.reviewRole),
}, null, 2)}\n`);
