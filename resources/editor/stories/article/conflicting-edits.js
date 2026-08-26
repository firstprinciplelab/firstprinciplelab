'use strict';
export default function story() {
  return {
    document: { id: 'article-conflicting-edits', title: 'Article Editor', version: 1, schemaVersion: 1, status: 'draft', blocks: [{id:'heading-1',type:'heading',level:1,children:[{text:'Article Editor'}]},{id:'paragraph-1',type:'paragraph',children:[{text:'A deterministic RawNode Editor Studio story.'}]}], meta: { definition: 'article', definitionVersion: 1 } },
    variables: { author: { name: 'Ada Lovelace' }, tenant: { name: 'RawNode' }, publication: { url: 'https://example.test/article' } },
    context: { actorId: 'story-author', tenantId: 'story-tenant', workspaceId: 'story-workspace', roles: ['editor','publisher'] },
    metadata: { scenario: 'conflicting-edits' }, operations: [{ id:'op-stale', type:'update_block', blockId:'paragraph-1', baseVersion:0, patch:{children:[{text:'Conflicting change'}]} }]
  };
}
