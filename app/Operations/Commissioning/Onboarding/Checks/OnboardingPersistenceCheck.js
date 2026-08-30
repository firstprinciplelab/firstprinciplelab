
'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';

const REQUIRED = [
  'createInvitation', 'createAssignment', 'createConflict', 'createChallenge',
  'upsertReceipt', 'appendAudit', 'appendOutbox', 'diagnostics',
];
const IDENTITY_REQUIRED = [
  'createPerson', 'createAccount', 'createMembership', 'findMembership',
  'updateMembership', 'listSessions', 'revokeSession',
];

export default class OnboardingPersistenceCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.persistence', title: 'Onboarding and identity persistence contracts' }); }
  async run(context) {
    const onboarding = context.onboarding?.repository;
    const identity = context.onboarding?.identity?.repository;
    const missing = [
      ...REQUIRED.filter((name) => typeof onboarding?.[name] !== 'function').map((name) => `onboarding.${name}`),
      ...IDENTITY_REQUIRED.filter((name) => typeof identity?.[name] !== 'function').map((name) => `identity.${name}`),
    ];
    const [onboardingDiagnostics, identityDiagnostics] = await Promise.all([
      onboarding?.diagnostics?.() || {}, identity?.diagnostics?.() || {},
    ]);
    const durable = context.onboarding?.driver === 'rawmongo' && identityDiagnostics.driver === 'rawmongo';
    if (context.config.production && !durable) missing.push('production durable drivers');
    return {
      status: missing.length ? CHECK_STATUS.FAIL : CHECK_STATUS.PASS,
      summary: missing.length ? `Missing: ${missing.join(', ')}` : 'Onboarding and identity persistence contracts are available.',
      evidence: { onboarding: onboardingDiagnostics, identity: identityDiagnostics, durable },
    };
  }
}
