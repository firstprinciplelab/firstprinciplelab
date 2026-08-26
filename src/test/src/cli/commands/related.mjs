'use strict';

import path from 'node:path';
import { FileDiscovery } from '../../discovery/FileDiscovery.mjs';
import { DependencyGraph } from '../../discovery/DependencyGraph.mjs';

export async function relatedTests(config, changed) {
  const files = (await new FileDiscovery(config).discover()).files;
  const graph = await new DependencyGraph().build(files);
  const absolute = changed.map((file) => path.resolve(config.rootDir, file));
  return { changed: absolute, tests: graph.impacted(absolute), graph };
}
