'use strict';

import { canonicalJson, deepFreeze, sha256 } from '#app/Files/Support/canonical.js';

export class HandoffManifestCompiler {
  compile({ engagement, files = [], createdBy, createdAt = new Date().toISOString() }) {
    const manifest = {
      schema: 'fpl.studio-handoff-manifest.v1',
      engagement: {
        id: engagement.id,
        title: engagement.title,
        clientOrganizationId: engagement.clientOrganizationId,
        version: engagement.version,
      },
      files: files.map(({ asset, version }) => ({
        assetId: asset.id,
        versionId: version.id,
        kind: asset.kind,
        title: asset.title,
        filename: version.safeName,
        mimeType: version.detectedMimeType,
        bytes: version.bytes,
        sha256: version.sha256,
        classification: version.classification,
      })).sort((a, b) => a.assetId.localeCompare(b.assetId)),
      createdBy,
      createdAt,
    };
    return deepFreeze({ ...manifest, fingerprint: sha256(manifest), json: canonicalJson(manifest) });
  }
}

export default HandoffManifestCompiler;
