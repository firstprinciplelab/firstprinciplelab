#!/usr/bin/env node
'use strict';

import { getFirstPrincipleLabStudio } from '../app/Studio/Runtime/StudioRuntime.js';

const runtime = await getFirstPrincipleLabStudio();
const evidence = {
  driver: runtime.config.driver,
  requireTransactions: runtime.config.requireTransactions,
  definition: {
    id: runtime.definition.id,
    version: runtime.definition.version,
    fingerprint: runtime.definition.fingerprint,
    states: runtime.definition.states.length,
    transitions: runtime.definition.transitions.length,
  },
  repository: runtime.studioRepository.constructor.name,
  workflowRepository: runtime.workflowRepository.constructor.name,
  clientProjection: runtime.clientProjectionCompiler.constructor.name,
};
console.log(JSON.stringify(evidence, null, 2));
