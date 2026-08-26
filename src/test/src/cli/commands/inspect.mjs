'use strict';

import { FileDiscovery } from '../../discovery/FileDiscovery.mjs';
import { DependencyGraph } from '../../discovery/DependencyGraph.mjs';

export async function inspectProject(config) {
  const discovery = await new FileDiscovery(config).discover();
  const graph = await new DependencyGraph().build(discovery.files);
  return { schemaVersion: 1, config, discovery: { files: discovery.files, diagnostics: discovery.diagnostics }, dependencyGraph: graph.toJSON() };
}
