'use strict';

import { LiveComponentCompiler } from './LiveComponentCompiler.js';
import { LiveDependencyGraph } from '../analysis/LiveDependencyGraph.js';
import { LIVE_STUDIO_SCHEMA_VERSION, LIVE_STUDIO_VERSION, digest, freeze } from '../support/index.js';

export class LiveManifestCompiler {
  constructor({ registry, stories = null, app = null, root = null } = {}) {
    this.registry = registry;
    this.stories = stories;
    this.components = new LiveComponentCompiler({ app, root });
    this.graph = new LiveDependencyGraph();
  }

  async compile({ refresh = false, includeStories = true } = {}) {
    const definitions = await this.registry.discover({ refresh });
    const components = [];
    const errors = [];
    const warnings = [];
    for (const definition of definitions) {
      const compiled = await this.components.compile(definition, { registry: this.registry });
      components.push(compiled);
      errors.push(...compiled.errors.map((item) => ({ component: definition.id, ...item })));
      warnings.push(...compiled.warnings.map((item) => ({ component: definition.id, ...item })));
    }
    const storyList = includeStories && this.stories ? await this.stories.list(null, { refresh }) : [];
    const manifest = {
      schemaVersion: LIVE_STUDIO_SCHEMA_VERSION,
      studioVersion: LIVE_STUDIO_VERSION,
      protocol: 'rawnode-live',
      components,
      applications: [],
      stories: storyList.map((story) => story.toJSON()),
      graph: this.graph.build(definitions),
      totals: {
        components: components.length,
        forms: components.filter((item) => item.type === 'form').length,
        pages: components.filter((item) => item.type === 'page').length,
        layouts: components.filter((item) => item.type === 'layout').length,
        collaboration: components.filter((item) => item.type === 'collaboration').length,
        stories: storyList.length,
        errors: errors.length,
        warnings: warnings.length,
      },
      errors,
      warnings,
    };
    manifest.buildId = digest(manifest);
    return freeze({ ...manifest, ok: errors.length === 0 });
  }
}
export default LiveManifestCompiler;
