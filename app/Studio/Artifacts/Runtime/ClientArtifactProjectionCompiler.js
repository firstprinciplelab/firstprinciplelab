'use strict';

import { deepFreeze, sha256 } from '#app/Files/Support/canonical.js';
import { WorkflowValidationError } from '#app/Workflow/Errors/WorkflowErrors.js';

export class ClientArtifactProjectionCompiler {
  compile({ instance, subject, snapshot }) {
    const { asset, version } = subject || {};
    if (!asset || !version) throw new WorkflowValidationError('File projection subject is incomplete.');
    if (instance.state !== 'CLIENT_AVAILABLE') {
      throw new WorkflowValidationError('Only client-available files may compile a client projection.');
    }
    const approved = (snapshot?.approvals || []).some((entry) => (
      entry.kind === 'artifact-client-share'
      && entry.outcome === 'approved'
      && entry.subjectRevision === instance.subjectRevision
    ));
    if (!approved) throw new WorkflowValidationError('Client-share approval is missing.');

    const projection = {
      id: `client-file:${version.id}`,
      workflowInstanceId: instance.id,
      schema: 'fpl.client-file-projection.v1',
      asset: {
        id: asset.id,
        engagementId: asset.scopeId,
        clientOrganizationId: asset.clientOrganizationId,
        kind: asset.kind,
        title: asset.title,
        description: asset.description,
      },
      version: {
        id: version.id,
        sequence: version.sequence,
        originalName: version.originalName,
        mimeType: version.detectedMimeType,
        bytes: version.bytes,
        sha256: version.sha256,
        classification: version.classification,
        previewMode: version.previewMode,
        state: instance.state,
      },
      compiledAt: new Date().toISOString(),
    };
    return deepFreeze({ ...projection, fingerprint: sha256(projection) });
  }
}

export default ClientArtifactProjectionCompiler;
