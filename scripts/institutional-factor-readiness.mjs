#!/usr/bin/env node
'use strict';

import config from '../config/multi-actor-commissioning.js';
import createContext from '../bootstrap/multi-actor-commissioning-context.js';
import { identityForEmail, actorFromIdentity } from '../app/Operations/Commissioning/Onboarding/Support/actors.js';

const context = await createContext();
const identity = await identityForEmail(context, config.reviewer.email);
if (!identity) throw new Error('Configured reviewer identity was not found.');
const actor = actorFromIdentity(context, identity);
const [passkeys, mfa, passkeyHealth, mfaHealth] = await Promise.all([
  context.onboarding.passkeys.list({ actor }), context.onboarding.mfa.list({ actor }),
  context.onboarding.passkeys.health(), context.onboarding.mfa.health(),
]);
process.stdout.write(`${JSON.stringify({
  reviewer: { accountId: actor.id, email: actor.email },
  passkeys: { count: passkeys.length, health: passkeyHealth },
  mfa: { records: mfa.length, enabled: mfa.some((entry) => entry?.enabled === true), health: mfaHealth },
}, null, 2)}\n`);
