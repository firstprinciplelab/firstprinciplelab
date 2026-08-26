'use strict';

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = (relative) => pathToFileURL(path.join(root, relative)).href;
const mappings = new Map([
  ['rawnode/editor', file('src/editor/src/editor/index.js')],
  ['rawnode/editor/testing', file('src/editor/src/editor/testing/index.js')],
  ['rawnode/editor/config', file('src/editor/config/editor.js')],
  ['rawnode/editor/client', file('src/editor/resources/assets/js/editor/index.js')],
  ['rawnode/editor/enterprise', file('src/editor/enterprise/index.js')],
  ['rawnode/editor/studio', file('src/editor/resources/assets/js/editor/studio/index.js')],
  ['rawnode/editor/transport', file('src/editor/resources/assets/js/editor/enterprise/index.js')],
  ['#editor', file('src/editor/src/editor/index.js')],
  ['#editor-client', file('src/editor/resources/assets/js/editor/index.js')],
  ['#editor/client', file('src/editor/resources/assets/js/editor/index.js')],
  ['#editor/enterprise', file('src/editor/resources/assets/js/editor/enterprise/index.js')],
  ['#editor/studio', file('src/editor/resources/assets/js/editor/studio/index.js')],
  ['#editor-enterprise', file('src/editor/resources/assets/js/editor/enterprise/index.js')],
  ['#editor-studio', file('src/editor/resources/assets/js/editor/studio/index.js')],
  ['#editor-offline-queue', file('src/editor/resources/assets/js/editor/transport/OfflineOperationQueue.js')],
  ['#raw-editor-class', file('src/editor/resources/assets/js/editor/RawEditor.js')],
  ['#editor-operations', file('src/editor/resources/assets/js/editor/operations.js')],
  ['#providers/EditorServiceProvider.js', file('src/foundation/providers/EditorServiceProvider.js')],
  ['#rawmongo', file('tools/stubs/rawmongo.mjs')],
  ['#rawsocket-client', file('tools/stubs/rawsocket-client.mjs')],
  ['#ws-client-routing', file('tools/stubs/rawsocket-client.mjs')],
  ['#routes-http', file('tools/stubs/routes.mjs')],
  ['#routes-ws', file('tools/stubs/routes.mjs')],
  ['#reactivity', file('tools/stubs/reactivity.mjs')],
  ['#domx', file('tools/stubs/domx.mjs')],
]);

export async function resolve(specifier, context, nextResolve) {
  const mapped = mappings.get(specifier);
  if (mapped) return { url: mapped, shortCircuit: true };
  return nextResolve(specifier, context);
}
