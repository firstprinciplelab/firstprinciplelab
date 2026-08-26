'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('existing-file targets preserve exact canonical anchors', async () => {
  const routes = await readFile(path.join(root, 'routes/web.js'), 'utf8');
  const live = await readFile(path.join(root, 'config/live.js'), 'utf8');
  assert.match(routes, /import \{ registerOfficialDocsRoutes \} from '\.\/official-docs\.js';/);
  assert.match(routes, /\.name\('docs\.rawmongo\.submodule'\);[\s\S]*registerOfficialDocsRoutes\(Router\);/);
  assert.match(live, /DOCS_MARKDOWN_LIVE_COMPONENTS/);
  assert.match(live, /supportedVersions: \[3, 2, 1\]/);
});
