'use strict';

import {
  createRawNodeReleaseWorkflowRuntime,
  getRawNodeReleaseWorkflowRuntime,
} from '../app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseWorkflowRuntime.js';

export default async function bootFirstPrincipleLabRawNodeReleaseWorkflow(options = {}) {
  if (options.runtime) return options.runtime;
  if (options.forceNew === true) return createRawNodeReleaseWorkflowRuntime(options);
  return getRawNodeReleaseWorkflowRuntime(options);
}
