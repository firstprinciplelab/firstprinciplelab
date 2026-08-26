'use strict';
export default function story() {
  return {
    document: { id: 'blog-post-default', title: 'Blog Post Editor', version: 1, schemaVersion: 1, status: 'draft', blocks: [{id:'heading-1',type:'heading',level:1,children:[{text:'Blog Post Editor'}]},{id:'paragraph-1',type:'paragraph',children:[{text:'A deterministic RawNode Editor Studio story.'}]}], meta: { definition: 'blog-post', definitionVersion: 1 } },
    variables: { author: { name: 'Ada Lovelace' }, tenant: { name: 'RawNode' }, publication: { url: 'https://example.test/blog-post' } },
    context: { actorId: 'story-author', tenantId: 'story-tenant', workspaceId: 'story-workspace', roles: ['editor','publisher'] },
    metadata: { scenario: 'default' }
  };
}
