#!/usr/bin/env node
'use strict';

import config from '../config/studio-commissioning.js';
import createContext from '../bootstrap/studio-commissioning-context.js';

const context = await createContext();
const studio = context.studio;
const report = {
  environment: config.environment,
  mode: config.mode,
  baseUrl: config.baseUrl,
  driver: studio.config.driver,
  transactionsRequired: studio.config.requireTransactions,
  developmentActorFallback: studio.config.developmentActorFallback,
  repository: studio.studioRepository.constructor.name,
  workflowRepository: studio.workflowRepository.constructor.name,
  definition: {
    id: studio.definition.id,
    version: studio.definition.version,
    fingerprint: studio.definition.fingerprint,
    states: studio.definition.states.length,
    transitions: studio.definition.transitions.length,
  },
  expectedRoutes: config.expectedRoutes,
  expectedCollections: config.expectedCollections,
  clientAConfigured: Boolean(config.clientA.email && config.clientA.organizationId),
  clientBConfigured: Boolean(config.clientB.email && config.clientB.organizationId),
  diagnostics: await studio.studioRepository.diagnostics(),
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
