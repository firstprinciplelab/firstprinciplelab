'use strict';

import { sha256, stableStringify, deepFreeze, nowIso } from '../support/index.js';
import { FrontendSourceScanner } from '../analysis/FrontendSourceScanner.js';
import { FrontendImportMapInspector } from '../analysis/FrontendImportMapInspector.js';
import { FrontendAssetGraph } from '../analysis/FrontendAssetGraph.js';
import { FrontendHydrationPlanner } from '../analysis/FrontendHydrationPlanner.js';
import { FrontendSecurityScanner } from '../analysis/FrontendSecurityScanner.js';
import { FrontendManifestValidator } from './FrontendManifestValidator.js';

export class FrontendManifestCompiler {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.scanner = options.scanner || new FrontendSourceScanner(options);
    this.importMapInspector = options.importMapInspector || new FrontendImportMapInspector(options);
    this.assetGraph = options.assetGraph || new FrontendAssetGraph(options);
    this.hydrationPlanner = options.hydrationPlanner || new FrontendHydrationPlanner(options);
    this.securityScanner = options.securityScanner || new FrontendSecurityScanner(options);
    this.validator = options.validator || new FrontendManifestValidator(options.limits || options);
    this.definitionRegistry = options.definitionRegistry || null;
    this.storyLoader = options.storyLoader || null;
    this.config = options.config || {};
  }

  async compile(options = {}) {
    const files = await this.scanner.scan(options);
    const importmap = await this.importMapInspector.inspect({ required: options.requiredImports || ['#reactive', '#mvc', '#frontend/', '#frontend-studio'] });
    const assetGraph = this.assetGraph.build(files, Object.fromEntries(importmap.entries.map((item) => [item.specifier, item.target])));
    const hydration = this.hydrationPlanner.plan(files, { defaultStrategy: this.config?.hydration?.strategy || 'immediate' });
    const security = await this.securityScanner.scan(files, options);
    const definitions = this.definitionRegistry ? await this.definitionRegistry.discover({ refresh: options.refresh === true }) : [];
    const stories = this.storyLoader ? await this.storyLoader.discover({ refresh: options.refresh === true }) : [];
    const routes = records(files, 'route').flatMap(routeRecords);
    const pages = records(files, 'page').map(pageRecord);
    const layouts = records(files, 'layout').map(layoutRecord);
    const components = records(files, 'component').map(componentRecord);
    const islands = records(files, 'island').map(islandRecord);
    const webComponents = components.filter((item) => item.tag);
    const features = records(files, 'feature').map(simpleRecord);
    const ui = records(files, 'ui').map(simpleRecord);
    const payload = {
      schemaVersion: 2,
      profile: String(this.config.profile || 'production'),
      mode: String(this.config.mode || 'spa'),
      generatedAt: nowIso(),
      definitions: definitions.map(({ definition: _definition, ...item }) => item),
      files,
      routes,
      pages,
      layouts,
      components,
      islands,
      webComponents,
      features,
      ui,
      stories: stories.map(({ data: _data, ...story }) => story),
      importmap,
      assetGraph,
      hydration,
      security,
    };
    const canonical = stableStringify({ ...payload, generatedAt: null });
    payload.buildId = sha256(canonical);
    payload.serializedBytes = Buffer.byteLength(stableStringify(payload));
    payload.validation = this.validator.validate(payload, { strictImports: this.config.strictImports !== false });
    return deepFreeze(payload);
  }
}
function records(files, kind) { return files.filter((file) => file.kind === kind); }
function simpleRecord(file) { return Object.freeze({ file: file.path, sha256: file.sha256, bytes: file.bytes }); }
function routeRecords(file) { const names = file.metadata?.routeNames?.length ? file.metadata.routeNames : [null]; return names.map((name) => Object.freeze({ file: file.path, name, path: file.metadata?.pagePath || null, sha256: file.sha256 })); }
function pageRecord(file) { return Object.freeze({ file: file.path, name: file.metadata?.pageName || null, path: file.metadata?.pagePath || null, mount: file.metadata?.exportsMount === true, unmount: file.metadata?.exportsUnmount === true, sha256: file.sha256 }); }
function layoutRecord(file) { return Object.freeze({ file: file.path, target: file.metadata?.layoutTarget || null, sha256: file.sha256 }); }
function componentRecord(file) { return Object.freeze({ file: file.path, key: file.metadata?.componentKey || null, tag: file.metadata?.customElement || null, sha256: file.sha256 }); }
function islandRecord(file) { return Object.freeze({ file: file.path, selectors: file.metadata?.islandSelectors || [], strategies: file.metadata?.hydrationStrategies || [], sha256: file.sha256 }); }
export default FrontendManifestCompiler;
