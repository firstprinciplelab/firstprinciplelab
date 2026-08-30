#!/usr/bin/env node
'use strict';

import config from '../config/multi-actor-commissioning.js';
import createContext from '../bootstrap/multi-actor-commissioning-context.js';
import { identityForEmail, actorFromIdentity, activeSession } from '../app/Operations/Commissioning/Onboarding/Support/actors.js';

const context = await createContext();
const identity = await identityForEmail(context, config.reviewer.email);
if (!identity) throw new Error('Configured reviewer identity was not found.');
const session = await activeSession(context, identity.account.id);
const actor = actorFromIdentity(context, identity, session);
const result = await context.onboarding.guard.assert({
  domain: config.target.domain,
  workflowInstanceId: config.target.workflowInstanceId,
  subjectId: config.target.subjectId,
  subjectRevision: config.target.subjectRevision,
  reviewRole: config.target.reviewRole,
  transition: config.target.transition,
}, actor);
process.stdout.write(`${JSON.stringify({ ok: true, assignment: result.assignment, conflict: result.conflict }, null, 2)}\n`);
