'use strict';
import { DATA_STUDIO_SCHEMA_VERSION, DATA_STUDIO_VERSION, digest, stableValue } from '../support/index.js';
import { DataModelCompiler } from './DataModelCompiler.js';
import { DataDependencyGraph } from '../analysis/DataDependencyGraph.js';
import { RelationGraphAnalyzer } from '../analysis/RelationGraphAnalyzer.js';
import { IndexCoverageAnalyzer } from '../analysis/IndexCoverageAnalyzer.js';
export class DataManifestCompiler {
  constructor(options = {}) { this.models = options.models || new DataModelCompiler(); this.dependencies = options.dependencies || new DataDependencyGraph(); this.relations = options.relations || new RelationGraphAnalyzer(); this.indexes = options.indexes || new IndexCoverageAnalyzer(); }
  compile(records = [], options = {}) {
    const definitions = records.map((record) => record.definition || (typeof record?.describe === 'function' ? record.describe() : record));
    const grouped = Object.fromEntries([...new Set(definitions.map((entry) => entry.kind))].sort().map((kind) => [kind, definitions.filter((entry) => entry.kind === kind).sort((a, b) => a.id.localeCompare(b.id)).map((entry) => stableValue(entry))]));
    const models = definitions.filter((entry) => entry.kind === 'model').map((entry) => this.models.compile(entry));
    const dependencyGraph = this.dependencies.build(definitions);
    const relationGraph = this.relations.analyze(definitions.filter((entry) => entry.kind === 'model'));
    const indexCoverage = models.map((entry) => this.indexes.analyze(entry));
    const stable = { schemaVersion: DATA_STUDIO_SCHEMA_VERSION, studioVersion: DATA_STUDIO_VERSION, profile: options.profile || 'enterprise', definitions: grouped, models, dependencyGraph, relationGraph, indexCoverage, sourceChecksums: stableValue(options.sourceChecksums || {}) };
    const buildId = digest(stable);
    return Object.freeze({ ...stable, buildId, generatedAt: options.generatedAt || new Date().toISOString(), counts: Object.freeze(Object.fromEntries(Object.entries(grouped).map(([kind, values]) => [kind, values.length]))) });
  }
}
export default DataManifestCompiler;
