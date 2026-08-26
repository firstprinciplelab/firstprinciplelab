'use strict';
export class DataStudioViewModel { build(manager, manifest = null) { return Object.freeze({ name: 'RawNode Data Studio', version: '1.0.0', health: manager.health(), metrics: manager.metrics(), manifest: manifest ? { buildId: manifest.buildId, counts: manifest.counts } : null }); } }
export default DataStudioViewModel;
