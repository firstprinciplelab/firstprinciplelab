#!/usr/bin/env node
'use strict';

import config from '../config/multi-actor-commissioning.js';
import createContext from '../bootstrap/multi-actor-commissioning-context.js';
import { identityForEmail, actorFromIdentity, activeSession } from '../app/Operations/Commissioning/Onboarding/Support/actors.js';

const apply = process.argv.includes('--apply');
if (!apply) {
  process.stdout.write('Dry run only. Re-run with --apply after setting FPL_MULTI_ACTOR_ALLOW_OFFBOARDING=true.\n');
  process.exit(0);
}
if (!config.allowOffboarding) throw new Error('FPL_MULTI_ACTOR_ALLOW_OFFBOARDING=true is required.');
const context = await createContext();
const reviewer = await identityForEmail(context, config.reviewer.email);
const ownerIdentity = await identityForEmail(context, config.owner.email);
const membership = reviewer?.memberships?.find((entry) => entry.organizationId === config.organizationId && entry.status === 'ACTIVE');
const ownerSession = ownerIdentity?.account ? await activeSession(context, ownerIdentity.account.id) : null;
if (!membership || !ownerIdentity || !ownerSession) throw new Error('Reviewer membership and an active owner session are required.');
const owner = actorFromIdentity(context, ownerIdentity, ownerSession);
const result = await context.onboarding.membership.offboard({
  membershipId: membership.id,
  reason: 'Explicit multi-actor commissioning offboarding and access-revocation verification.',
}, owner);
process.stdout.write(`${JSON.stringify({ ok: true, result }, null, 2)}\n`);
