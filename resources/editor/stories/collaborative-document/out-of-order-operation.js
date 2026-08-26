'use strict';
export default function story() {
  return {
    document: { id: 'collaborative-document-out-of-order-operation', title: 'Collaborative Document Editor', version: 1, schemaVersion: 1, status: 'draft', blocks: [{id:'heading-1',type:'heading',level:1,children:[{text:'Collaborative Document Editor'}]},{id:'paragraph-1',type:'paragraph',children:[{text:'A deterministic RawNode Editor Studio story.'}]}], meta: { definition: 'collaborative-document', definitionVersion: 1 } },
    variables: { author: { name: 'Ada Lovelace' }, tenant: { name: 'RawNode' }, publication: { url: 'https://example.test/collaborative-document' } },
    context: { actorId: 'story-author', tenantId: 'story-tenant', workspaceId: 'story-workspace', roles: ['editor','publisher'] },
    metadata: { scenario: 'out-of-order-operation' }, operations: [{ id:'op-stale', type:'update_block', blockId:'paragraph-1', baseVersion:0, patch:{children:[{text:'Conflicting change'}]} }]
  };
}
