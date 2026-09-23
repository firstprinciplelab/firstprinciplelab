'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';

export default class StudioEnvironmentCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.environment',
      title: 'Studio and Client Portal environment authority',
      description: 'Validates production drivers, purpose-separated secrets, and acceptance actors.',
    });
  }

  async run({ config, studio }) {
    const runtimeConfig = studio?.config || {};
    const failures = [];
    const recommendations = [];

    if (config.production && runtimeConfig.driver !== 'rawmongo') failures.push('Studio driver is not RawMongo.');
    if (config.production && runtimeConfig.requireTransactions !== true) failures.push('Studio transactions are not required.');
    if (config.production && runtimeConfig.developmentActorFallback === true) failures.push('Development actor fallback is enabled.');

    const secrets = [
      runtimeConfig.csrfSecret,
      runtimeConfig.clientPortalCsrfSecret,
      runtimeConfig.publicProjectionSecret,
    ].filter(Boolean).map(String);
    if (config.production && secrets.some((value) => value.length < 32)) failures.push('A Studio secret is shorter than 32 characters.');
    if (new Set(secrets).size !== secrets.length) failures.push('Studio cryptographic purposes reuse the same secret.');

    if (config.mode === 'acceptance') {
      if (!config.clientA.email || !config.clientA.password || !config.clientA.organizationId) {
        failures.push('Client A commissioning credentials and organization are incomplete.');
      }
      if (!config.clientB.email || !config.clientB.password || !config.clientB.organizationId) {
        failures.push('Client B commissioning credentials and organization are incomplete.');
      }
      if (!config.clientA.engagementId || !config.clientB.engagementId) {
        failures.push('Both client engagement IDs are required for cross-client acceptance.');
      }
    } else {
      if (!config.clientA.email) recommendations.push('Configure Client A before acceptance mode.');
      if (!config.clientB.email) recommendations.push('Configure Client B before acceptance mode.');
    }

    if (
      config.clientA.organizationId
      && config.clientB.organizationId
      && config.clientA.organizationId === config.clientB.organizationId
    ) failures.push('Client A and Client B must belong to different organizations.');

    return {
      status: failures.length
        ? (config.mode === 'preflight' ? CHECK_STATUS.BLOCKED : CHECK_STATUS.FAIL)
        : CHECK_STATUS.PASS,
      summary: failures.length
        ? `${failures.length} Studio environment requirement(s) are unresolved.`
        : 'Studio and Client Portal environment authority is coherent.',
      evidence: {
        environment: config.environment,
        mode: config.mode,
        driver: runtimeConfig.driver || null,
        transactionsRequired: runtimeConfig.requireTransactions === true,
        developmentActorFallback: runtimeConfig.developmentActorFallback === true,
        clientOrganizationsDistinct: config.clientA.organizationId !== config.clientB.organizationId,
        failures,
      },
      recommendations,
    };
  }
}
