'use strict';

import bootFirstPrincipleLabWorkflow from './workflow.js';
import bootFirstPrincipleLabResearchWorkflow from './research-workflow.js';
import { bootInstitutionalRuntime, setInstitutionalWorkflow } from '../app/Identity/Runtime/InstitutionalRuntime.js';

export default async function bootFirstPrincipleLabInstitutionalRuntime(options = {}) {
  const institutional = await bootInstitutionalRuntime(options);
  const database = options.database ?? institutional.bindings.database;
  const workflow = options.workflow ?? await bootFirstPrincipleLabWorkflow({ ...options, database });
  const researchWorkflow = options.researchWorkflow ?? await bootFirstPrincipleLabResearchWorkflow({ ...options, database });
  setInstitutionalWorkflow(workflow);
  return {
    institutional: await bootInstitutionalRuntime(),
    workflow,
    researchWorkflow,
  };
}
