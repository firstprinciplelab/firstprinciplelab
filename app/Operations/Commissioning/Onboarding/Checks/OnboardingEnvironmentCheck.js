
'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';

export default class OnboardingEnvironmentCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.environment', title: 'Multi-actor environment authority' }); }
  async run(context) {
    const onboarding = context.onboarding?.config || {};
    const production = context.config.production === true;
    const secrets = [onboarding.invitation?.secret, onboarding.csrf?.secret, onboarding.stepUp?.secret].map((value) => String(value || ''));
    const issues = [];
    if (production && context.onboarding?.driver !== 'rawmongo') issues.push('Production onboarding persistence is not RawMongo.');
    if (production && secrets.some((value) => Buffer.byteLength(value) < 32)) issues.push('One or more purpose-specific onboarding secrets are missing or shorter than 32 bytes.');
    if (production && new Set(secrets).size !== secrets.length) issues.push('Onboarding secrets are not purpose-separated.');
    if (production && !String(onboarding.passkey?.origin || '').startsWith('https://')) issues.push('Production passkey origin is not HTTPS.');
    if (context.config.mode !== 'preflight' && !context.config.reviewer.email) issues.push('Reviewer email is required outside preflight mode.');
    return {
      status: issues.length ? CHECK_STATUS.FAIL : CHECK_STATUS.PASS,
      summary: issues.length ? issues.join(' ') : 'Multi-actor environment authority is explicit.',
      evidence: {
        driver: context.onboarding?.driver || null,
        passkeyOrigin: onboarding.passkey?.origin || null,
        invitationOrigin: onboarding.invitation?.baseUrl || null,
        secretsConfigured: secrets.map((value) => Buffer.byteLength(value) >= 32),
        secretsPurposeSeparated: new Set(secrets).size === secrets.length,
      },
      recommendations: issues,
    };
  }
}
