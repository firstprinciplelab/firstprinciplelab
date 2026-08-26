'use strict';

import { StyleIRRegistry } from './StyleIRRegistry.js';
import { StyleDiffEngine } from './StyleDiffEngine.js';
import { StylePatchCompiler } from './StylePatchCompiler.js';
import { StyleInvalidationPlanner } from './StyleInvalidationPlanner.js';
import { StyleQueryEngine } from './StyleQueryEngine.js';
import { StyleProvenanceGraph } from './StyleProvenanceGraph.js';
import { AdaptiveStylePlanner } from './AdaptiveStylePlanner.js';
import { IncrementalStyleCompiler } from './IncrementalStyleCompiler.js';
import { deepFreeze } from './support.js';

export class StyleIntelligenceManager {
  constructor(options = {}) {
    this.metrics = options.metrics || null;
    this.registry = options.registry || new StyleIRRegistry({ maxSheets: options.maxSheets, maxNodes: options.maxNodes, metrics: this.metrics });
    this.diff = options.diff || new StyleDiffEngine({ maxChanges: options.maxChanges, replaceThreshold: options.replaceThreshold });
    this.patch = options.patch || new StylePatchCompiler({ maxOperations: options.maxPatchOperations, preferReplace: options.preferReplace });
    this.compiler = options.incrementalCompiler || new IncrementalStyleCompiler({ compiler: options.compiler, registry: this.registry, ruleIndex: options.ruleIndex, diffEngine: this.diff, patchCompiler: this.patch, metrics: this.metrics });
    this.invalidation = options.invalidation || new StyleInvalidationPlanner({ registry: this.registry, maxResults: options.maxInvalidations });
    this.queryEngine = options.query || new StyleQueryEngine({ registry: this.registry, maxResults: options.maxQueryResults });
    this.provenance = options.provenance || new StyleProvenanceGraph({ registry: this.registry, maxDepth: options.maxProvenanceDepth });
    this.adaptive = options.adaptive || new AdaptiveStylePlanner({ maxRules: options.maxAdaptiveRules });
  }

  compile(id, source, options = {}) { return this.compiler.compile(source, { ...options, id }); }
  registerCompiled(compiled, options = {}) { return this.compiler.registerCompiled(compiled, options); }
  document(id) { return this.registry.get(id); }
  remove(id, options = {}) { return this.compiler.remove(id, options); }
  query(input = {}) { return this.queryEngine.query(input); }
  explain(id) { return this.queryEngine.explain(id); }
  trace(id, options = {}) { return this.provenance.trace(id, options); }
  invalidate(input = {}) { return this.invalidation.plan(input); }
  planAdaptive(context, rules) { return this.adaptive.plan(context, rules); }
  snapshot() { return deepFreeze({ registry: this.registry.snapshot(), provenance: this.provenance.snapshot() }); }
  clear() { this.registry.clear(); }
}

export default StyleIntelligenceManager;
