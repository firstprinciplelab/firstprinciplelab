'use strict';

import bootFirstPrincipleLabWorkflow from './workflow.js';
import { bootInstitutionalRuntime, setInstitutionalWorkflow } from '../app/Identity/Runtime/InstitutionalRuntime.js';

export default async function bootFirstPrincipleLabInstitutionalRuntime(options = {}) {
  const institutional = await bootInstitutionalRuntime(options);
  const workflow = options.workflow ?? await bootFirstPrincipleLabWorkflow({
    ...options,
    database: options.database ?? institutional.bindings.database,
  });
  setInstitutionalWorkflow(workflow);
  return { institutional: await bootInstitutionalRuntime(), workflow };
}
