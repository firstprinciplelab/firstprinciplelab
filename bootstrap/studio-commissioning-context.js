'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootStudio from './studio.js';
import studioConfig from '../config/studio.js';

export default async function createStudioCommissioningContext() {
  const context = await loadInstitutionalContext();
  const studio = await bootStudio({
    ...context,
    institutional: context.institutional || context,
    database: context.database || context.db || null,
    config: studioConfig,
  });
  return Object.freeze({
    ...context,
    institutional: context.institutional || null,
    studio,
    acceptanceState: new Map(),
  });
}
