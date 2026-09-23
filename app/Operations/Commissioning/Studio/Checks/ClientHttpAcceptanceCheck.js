'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import ClientPortalAcceptanceClient from '../Http/ClientPortalAcceptanceClient.js';

export default class ClientHttpAcceptanceCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.client-http-acceptance',
      title: 'Client Portal HTTP isolation acceptance',
      description: 'Authenticates two client actors and probes own, foreign, and list routes.',
      modes: ['acceptance'],
      timeoutMs: 180_000,
    });
  }

  async run({ config, studio }) {
    for (const client of [config.clientA, config.clientB]) {
      if (!client.email || !client.password || !client.engagementId) {
        return { status: CHECK_STATUS.BLOCKED, summary: 'Client credentials and engagement IDs are required.' };
      }
    }

    const clientA = new ClientPortalAcceptanceClient({ baseUrl: config.baseUrl, timeoutMs: config.timeoutMs });
    const clientB = new ClientPortalAcceptanceClient({ baseUrl: config.baseUrl, timeoutMs: config.timeoutMs });
    const [authA, authB] = await Promise.all([
      clientA.signIn(config.clientA),
      clientB.signIn(config.clientB),
    ]);
    if (!authA.authenticated || !authB.authenticated) {
      return {
        status: CHECK_STATUS.FAIL,
        summary: 'One or both client identities could not authenticate.',
        evidence: {
          clientAStatus: authA.response.status,
          clientBStatus: authB.response.status,
        },
      };
    }

    const [portalA, portalB, ownA, ownB, foreignA, foreignB] = await Promise.all([
      clientA.portal(),
      clientB.portal(),
      clientA.engagement(config.clientA.engagementId),
      clientB.engagement(config.clientB.engagementId),
      clientA.engagement(config.clientB.engagementId),
      clientB.engagement(config.clientA.engagementId),
    ]);

    const engagementA = await studio.engagementService.getEngagement(config.clientA.engagementId);
    const engagementB = await studio.engagementService.getEngagement(config.clientB.engagementId);
    const comparisonA = clientA.privacyComparison(ownA, foreignA, [engagementB.id, engagementB.title]);
    const comparisonB = clientB.privacyComparison(ownB, foreignB, [engagementA.id, engagementA.title]);
    const portalALeak = portalA.body.includes(engagementB.id) || portalA.body.includes(engagementB.title);
    const portalBLeak = portalB.body.includes(engagementA.id) || portalB.body.includes(engagementA.title);

    const ok = ownA.status === 200 && ownB.status === 200
      && comparisonA.deniedIsPrivacySafe && comparisonB.deniedIsPrivacySafe
      && comparisonA.leakedTerms.length === 0 && comparisonB.leakedTerms.length === 0
      && !portalALeak && !portalBLeak;

    return {
      status: ok ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: ok
        ? 'Two authenticated client sessions remain isolated over HTTP.'
        : 'Client Portal HTTP isolation failed.',
      evidence: {
        clientA: {
          portalStatus: portalA.status,
          ownStatus: ownA.status,
          foreignStatus: foreignA.status,
          leakedTerms: comparisonA.leakedTerms,
        },
        clientB: {
          portalStatus: portalB.status,
          ownStatus: ownB.status,
          foreignStatus: foreignB.status,
          leakedTerms: comparisonB.leakedTerms,
        },
        portalALeak,
        portalBLeak,
      },
    };
  }
}
