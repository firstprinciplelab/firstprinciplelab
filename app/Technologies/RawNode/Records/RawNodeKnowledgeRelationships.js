'use strict';

import FPL_KNOWLEDGE_REGISTRY from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';
import { deepFreeze } from '#app/Knowledge/Records/RecordAuthority.js';

export function rawNodeKnowledgeRelationships(recordOrId) {
  const id = typeof recordOrId === 'string' ? recordOrId : recordOrId?.id;
  if (!id) return Object.freeze([]);

  return deepFreeze(
    FPL_KNOWLEDGE_REGISTRY.relatedToRawNode(id).map((record) => ({
      id: record.id,
      type: record.type,
      typeLabel: FPL_KNOWLEDGE_REGISTRY.typeLabel(record.type),
      title: record.title,
      summary: record.summary,
      status: record.status,
      canonicalPath: record.canonicalPath,
      authorityClassification: record.authority.classification,
    })),
  );
}

export default rawNodeKnowledgeRelationships;
