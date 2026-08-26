'use strict';

import { ClientSchema } from '#editor-client';

export function createApplicationClientSchema() {
  const schema = new ClientSchema({ unknownBlock: 'preserve' });
  schema.registerBlock('acme.callout', {
    create(block) {
      const element = document.createElement('aside');
      element.className = `acme-callout acme-callout--${block.attrs?.tone || 'info'}`;
      element.dataset.blockId = block.id;
      element.textContent = block.children?.map((leaf) => leaf.text).join('') || '';
      return element;
    },
    update(element, block) {
      element.className = `acme-callout acme-callout--${block.attrs?.tone || 'info'}`;
      element.textContent = block.children?.map((leaf) => leaf.text).join('') || '';
      return element;
    },
  });
  schema.registerMark('highlight', {
    tag: 'mark',
    attributes: (value) => ({ 'data-tone': value || 'yellow' }),
  });
  return schema.compile();
}
