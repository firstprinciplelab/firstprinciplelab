

'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { actorFromIdentity, identityForEmail } from '../Support/actors.js';

export default class FactorReadinessCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.factor-readiness', title: 'Passkey and MFA readiness', modes: ['acceptance', 'offboarding'] }); }
  async run(context) {
    const identity = context.acceptanceState?.get('reviewerIdentity') || await identityForEmail(context, context.config.reviewer.email);
    const actor = actorFromIdentity(context, identity);
    if (!actor) return { status: CHECK_STATUS.BLOCKED, summary: 'Reviewer identity is unavailable.' };
    const [passkeys, mfa, passkeyHealth, mfaHealth] = await Promise.all([
      context.onboarding.passkeys.list({ actor }), context.onboarding.mfa.list({ actor }),
      context.onboarding.passkeys.health(), context.onboarding.mfa.health(),
    ]);
    const configuredRpId = String(context.onboarding.config.passkey?.rpId || '');
    const configuredOrigin = String(context.onboarding.config.passkey?.origin || '');
    const actualOrigins = new Set((passkeyHealth?.origins || []).map(String));
    const rpMatches = !passkeyHealth?.rpId || String(passkeyHealth.rpId) === configuredRpId;
    const originMatches = !actualOrigins.size || actualOrigins.has(configuredOrigin);
    const passkeyReady = passkeys.length > 0;
    const mfaReady = mfa.some((entry) => entry?.enabled === true || entry?.confirmedAt || entry?.confirmed_at || entry?.factors?.length);
    const blocked = (context.config.factors.requirePasskey && !passkeyReady)
      || (context.config.factors.requireMfa && !mfaReady)
      || !rpMatches || !originMatches;
    return {
      status: blocked ? CHECK_STATUS.BLOCKED : CHECK_STATUS.PASS,
      summary: blocked ? 'Required reviewer factors or passkey relying-party authority are incomplete.' : 'Required reviewer authentication factors and relying-party authority are present.',
      evidence: {
        passkeyHealth, mfaHealth, passkeyCount: passkeys.length, mfaReady,
        configuredRpId, configuredOrigin, rpMatches, originMatches,
      },
      recommendations: blocked ? ['Complete factor enrollment and confirm RawNode Auth RP ID/origin parity before governance acceptance.'] : [],
    };
  }
}
