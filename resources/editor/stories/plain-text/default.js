'use strict';
export default function story() {
  return {
    document: { id: 'plain-text-default', title: 'Plain Text Editor', version: 1, schemaVersion: 1, status: 'draft', blocks: [{id:'heading-1',type:'heading',level:1,children:[{text:'Plain Text Editor'}]},{id:'paragraph-1',type:'paragraph',children:[{text:'A deterministic RawNode Editor Studio story.'}]}], meta: { definition: 'plain-text', definitionVersion: 1 } },
    variables: { author: { name: 'Ada Lovelace' }, tenant: { name: 'RawNode' }, publication: { url: 'https://example.test/plain-text' } },
    context: { actorId: 'story-author', tenantId: 'story-tenant', workspaceId: 'story-workspace', roles: ['editor','publisher'] },
    metadata: { scenario: 'default' }
  };
}
