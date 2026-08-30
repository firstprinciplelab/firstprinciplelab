'use strict';

import { deepFreeze, sha256 } from '../Support/canonical.js';

export class StudioInternalProjectionCompiler {
  compile({ engagement, records = [], workflow = null }) {
    const projection = {
      schema: 'fpl.studio-engagement-internal-projection.v1',
      engagement,
      records,
      workflow: workflow ? {
        instanceId: workflow.id,
        state: workflow.state,
        version: workflow.version,
        updatedAt: workflow.updatedAt,
      } : null,
    };
    return deepFreeze({ ...projection, fingerprint: sha256(projection) });
  }
}

export default StudioInternalProjectionCompiler;
