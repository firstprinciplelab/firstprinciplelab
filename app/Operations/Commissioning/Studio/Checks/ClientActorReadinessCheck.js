'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { clientActor, identityForEmail, activeMembership } from '../Support/actors.js';

export default class ClientActorReadinessCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.client-actors',
      title: 'Client organization and actor readiness',
      description: 'Confirms two independent client identities and active organization memberships.',
      modes: ['acceptance', 'restart', 'recovery'],
    });
  }

  async run(context) {
    const results = [];
    for (const [label, client] of [['clientA', context.config.clientA], ['clientB', context.config.clientB]]) {
      if (!client.email || !client.organizationId) {
        results.push({ label, ready: false, reason: 'configuration-missing' });
        continue;
      }
      const identity = await identityForEmail(context, client.email);
      const membership = await activeMembership(context, identity, client.organizationId);
      const actor = membership ? await clientActor(context, client) : null;
      results.push({
        label,
        ready: Boolean(identity?.account && membership && actor),
        accountId: identity?.account?.id || null,
        membershipId: membership?.id || null,
        organizationId: membership?.organizationId || null,
        roles: membership?.roles || [],
        permissions: membership?.permissions || [],
      });
      if (actor) context.acceptanceState?.set(`${label}Actor`, actor);
    }
    const ready = results.every((item) => item.ready);
    const distinctAccounts = ready && results[0].accountId !== results[1].accountId;
    const distinctOrganizations = ready && results[0].organizationId !== results[1].organizationId;
    return {
      status: ready && distinctAccounts && distinctOrganizations ? CHECK_STATUS.PASS : CHECK_STATUS.BLOCKED,
      summary: ready && distinctAccounts && distinctOrganizations
        ? 'Two independent client actors are ready for isolation acceptance.'
        : 'Two independent active client actors are required.',
      evidence: { results, distinctAccounts, distinctOrganizations },
    };
  }
}
