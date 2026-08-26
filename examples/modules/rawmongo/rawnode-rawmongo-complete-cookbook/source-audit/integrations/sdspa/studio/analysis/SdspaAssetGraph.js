'use strict';
import { SdspaDependencyGraph } from './SdspaDependencyGraph.js';
export class SdspaAssetGraph extends SdspaDependencyGraph {
  build(assets = []) { return super.build(assets, { kind: 'asset' }); }
}
export default SdspaAssetGraph;
