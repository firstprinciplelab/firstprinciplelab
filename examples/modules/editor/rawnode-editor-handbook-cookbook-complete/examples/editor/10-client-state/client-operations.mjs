'use strict';

import {
  applyClientOperationDetailed,
  applyMarkOperation,
  batchOperation,
  deleteTextOperation,
  insertBlockOperation,
  insertTextOperation,
  moveBlockOperation,
  removeBlockOperation,
  removeMarkOperation,
  replaceDocumentOperation,
  replaceTextOperation,
  setMetaOperation,
  setTitleOperation,
  splitBlockOperation,
  updateBlockOperation,
} from 'rawnode/editor/client';

let document = {
  id: 'client-ops', version: 0, title: 'Client', meta: {},
  blocks: [
    { id: 'a', type: 'paragraph', children: [{ text: 'Alpha' }] },
    { id: 'b', type: 'paragraph', children: [{ text: 'Beta' }] },
  ],
};
const operations = [
  updateBlockOperation(document, 'a', { children: [{ text: 'Updated' }] }),
  insertBlockOperation({ ...document, version: 1 }, 1, { id: 'c', type: 'paragraph', children: [{ text: 'C' }] }),
  moveBlockOperation({ ...document, version: 2 }, 'b', 0),
  setMetaOperation({ ...document, version: 3 }, { local: true }),
  setTitleOperation({ ...document, version: 4 }, 'Client operations'),
  insertTextOperation({ ...document, version: 5 }, 'a', 1, 'x'),
  deleteTextOperation({ ...document, version: 6 }, 'a', 0, 1),
  replaceTextOperation({ ...document, version: 7 }, 'a', 0, 1, 'Z'),
  splitBlockOperation({ ...document, version: 8 }, 'a', 2, { id: 'a-split' }),
  applyMarkOperation({ ...document, version: 9 }, 'a', 0, 2, 'bold', true),
  removeMarkOperation({ ...document, version: 10 }, 'a', 0, 2, 'bold'),
  removeBlockOperation({ ...document, version: 11 }, 'b'),
  batchOperation({ ...document, version: 12 }, [setTitleOperation(document, 'Nested')]),
  replaceDocumentOperation({ ...document, version: 13 }, { title: 'Replacement', blocks: [{ id: 'r', type: 'paragraph', children: [{ text: 'R' }] }] }),
];
const output = [];
for (const input of operations) {
  const operation = { ...input, baseVersion: document.version };
  const result = applyClientOperationDetailed(document, operation);
  document = result.document;
  output.push({ type: operation.type, version: document.version, inverse: result.inverse });
}
process.stdout.write(`${JSON.stringify({ output, document }, null, 2)}\n`);
