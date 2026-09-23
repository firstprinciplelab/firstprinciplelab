'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import ClientProjectionFailureInjector from '../../../../Studio/Security/ClientProjectionFailureInjector.js';
import { clientActor } from '../Support/actors.js';

export default class ClientProjectionIsolationCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.client-projection-isolation',
      title: 'Client projection and cross-organization isolation',
      description: 'Verifies allowlisted projections, recursive leakage rejection, and cross-client denial.',
      modes: ['acceptance', 'restart', 'recovery'],
    });
  }

  async run(context) {
    const { config, studio } = context;
    if (!config.clientA.engagementId || !config.clientB.engagementId) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'Two client engagement IDs are required.' };
    }

    const actorA = context.acceptanceState?.get('clientAActor') || await clientActor(context, config.clientA);
    const actorB = context.acceptanceState?.get('clientBActor') || await clientActor(context, config.clientB);
    if (!actorA || !actorB) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'Client actors are unavailable.' };
    }

    const engagementA = await studio.engagementService.getEngagement(config.clientA.engagementId);
    const engagementB = await studio.engagementService.getEngagement(config.clientB.engagementId);
    const projectionA = await studio.clientPortal.show(engagementA.id, actorA);
    const projectionB = await studio.clientPortal.show(engagementB.id, actorB);

    let crossADenied = false;
    let crossBDenied = false;
    try { await studio.clientPortal.show(engagementB.id, actorA); } catch { crossADenied = true; }
    try { await studio.clientPortal.show(engagementA.id, actorB); } catch { crossBDenied = true; }

    const injector = new ClientProjectionFailureInjector();
    const injectedFailures = [];
    for (const mode of ['reviewer-comments', 'credential', 'internal']) {
      try {
        studio.clientIsolationGuard.assertProjection(injector.inject(projectionA, mode));
        injectedFailures.push(mode);
      } catch {}
    }

    const serializedA = JSON.stringify(projectionA);
    const serializedB = JSON.stringify(projectionB);
    const leakedForeignA = serializedA.includes(engagementB.id) || serializedA.includes(engagementB.title);
    const leakedForeignB = serializedB.includes(engagementA.id) || serializedB.includes(engagementA.title);
    const ok = crossADenied && crossBDenied && !injectedFailures.length
      && !leakedForeignA && !leakedForeignB;

    return {
      status: ok ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: ok
        ? 'Client projections are organization-isolated and reject restricted fields.'
        : 'Client projection isolation failed.',
      evidence: {
        engagementA: engagementA.id,
        engagementB: engagementB.id,
        projectionAFingerprint: projectionA.fingerprint,
        projectionBFingerprint: projectionB.fingerprint,
        crossADenied,
        crossBDenied,
        injectedFailures,
        leakedForeignA,
        leakedForeignB,
      },
    };
  }
}
