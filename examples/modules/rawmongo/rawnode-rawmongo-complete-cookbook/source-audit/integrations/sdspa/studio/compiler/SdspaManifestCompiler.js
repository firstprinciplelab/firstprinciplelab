'use strict';

import { SdspaManifest } from '../../server/SdspaManifest.js';
import { SDSPA_PROTOCOL_VERSION, SDSPA_MIN_PROTOCOL_VERSION } from '../../core/constants.js';
import { SdspaAssetDefinition } from '../contracts/SdspaAssetDefinition.js';
import { SdspaModuleDefinition } from '../contracts/SdspaModuleDefinition.js';
import { SdspaLintReport } from '../validation/SdspaLintReport.js';
import { SdspaApplicationValidator } from '../validation/SdspaApplicationValidator.js';
import { SdspaPageValidator } from '../validation/SdspaPageValidator.js';
import { SdspaLayoutValidator } from '../validation/SdspaLayoutValidator.js';
import { SdspaRegionValidator } from '../validation/SdspaRegionValidator.js';
import { SdspaModuleValidator } from '../validation/SdspaModuleValidator.js';
import { SdspaAssetValidator } from '../validation/SdspaAssetValidator.js';
import { SdspaFormValidator } from '../validation/SdspaFormValidator.js';
import { SdspaIntegrationValidator } from '../validation/SdspaIntegrationValidator.js';
import { SdspaDependencyGraph } from '../analysis/SdspaDependencyGraph.js';
import { SdspaAssetGraph } from '../analysis/SdspaAssetGraph.js';
import { SdspaRegionAnalyzer } from '../analysis/SdspaRegionAnalyzer.js';
import { SdspaLifecycleAnalyzer } from '../analysis/SdspaLifecycleAnalyzer.js';
import { SdspaOwnershipAnalyzer } from '../analysis/SdspaOwnershipAnalyzer.js';
import { SdspaSecurityScanner } from '../analysis/SdspaSecurityScanner.js';
import { deepFreeze, digest, stableValue, SDSPA_STUDIO_SCHEMA_VERSION, SDSPA_STUDIO_VERSION } from '../support/index.js';

export class SdspaManifestCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.stories = options.stories;
    this.importMap = options.importMap;
    this.config = options.config || {};
    this.applicationValidator = new SdspaApplicationValidator();
    this.pageValidator = new SdspaPageValidator();
    this.layoutValidator = new SdspaLayoutValidator();
    this.regionValidator = new SdspaRegionValidator();
    this.moduleValidator = new SdspaModuleValidator();
    this.assetValidator = new SdspaAssetValidator();
    this.formValidator = new SdspaFormValidator();
    this.integrationValidator = new SdspaIntegrationValidator();
    this.dependencyGraph = new SdspaDependencyGraph();
    this.assetGraph = new SdspaAssetGraph();
    this.regionAnalyzer = new SdspaRegionAnalyzer();
    this.lifecycleAnalyzer = new SdspaLifecycleAnalyzer();
    this.ownershipAnalyzer = new SdspaOwnershipAnalyzer();
    this.securityScanner = new SdspaSecurityScanner(this.config.security || {});
  }

  async compile(options = {}) {
    await this.registry.discover({ refresh: options.refresh === true });
    await this.stories.discover({ refresh: options.refresh === true });
    const records = this.registry.list();
    const byKind = (kind) => records.filter((record) => record.kind === kind).map((record) => record.definition.toJSON());
    const applications = byKind('application'); const pages = byKind('page'); const layouts = byKind('layout');
    const regions = byKind('region'); const modules = byKind('module'); const assets = byKind('asset');
    const forms = byKind('form'); const integrations = byKind('integration');
    const report = new SdspaLintReport();
    report.merge(this.registry.issues); report.merge(this.stories.issues);
    const pageIds = new Set(pages.flatMap((item) => [item.id.toLowerCase(), item.name.toLowerCase()]));
    const layoutIds = new Set(layouts.flatMap((item) => [item.id.toLowerCase(), item.name.toLowerCase()]));
    for (const application of applications) report.merge(this.applicationValidator.validate(application, { pages: pageIds, layouts: layoutIds }).issues);
    for (const page of pages) report.merge(this.pageValidator.validate(page, { strict: this.config.strict !== false }).issues);
    for (const layout of layouts) report.merge(this.layoutValidator.validate(layout, { strict: this.config.strict !== false }).issues);
    for (const region of regions) report.merge(this.regionValidator.validate(region).issues);
    for (const module of modules) report.merge(this.moduleValidator.validate(module, { allowedPrefixes: this.config.security?.allowedModulePrefixes || ['#', '/assets/js/'] }).issues);
    for (const asset of assets) report.merge(this.assetValidator.validate(asset, { sameOrigin: this.config.security?.sameOrigin !== false, allowedOrigins: this.config.security?.allowedOrigins || [] }).issues);
    for (const form of forms) report.merge(this.formValidator.validate(form).issues);
    for (const integration of integrations) report.merge(this.integrationValidator.validate(integration, { allowedPrefixes: this.config.security?.allowedModulePrefixes || ['#', '/assets/js/'] }).issues);
    const moduleGraph = this.dependencyGraph.build(modules, { kind: 'module' }); report.merge(moduleGraph.missing.map((item) => ({ level: 'error', code: 'SDSPA_MODULE_DEPENDENCY_MISSING', ...item }))); report.merge(moduleGraph.cycles.map((cycle) => ({ level: 'error', code: 'SDSPA_MODULE_DEPENDENCY_CYCLE', cycle })));
    const assetGraph = this.assetGraph.build(assets); report.merge(assetGraph.missing.map((item) => ({ level: 'error', code: 'SDSPA_ASSET_DEPENDENCY_MISSING', ...item }))); report.merge(assetGraph.cycles.map((cycle) => ({ level: 'error', code: 'SDSPA_ASSET_DEPENDENCY_CYCLE', cycle })));
    const regionAnalysis = this.regionAnalyzer.analyze(regions); report.merge(regionAnalysis.issues);
    const lifecycle = this.lifecycleAnalyzer.analyze(modules, integrations); report.merge(lifecycle.issues);
    const ownership = this.ownershipAnalyzer.analyze({ integrations }); report.merge(ownership.issues);
    const security = this.securityScanner.scan({ pages, layouts, modules, assets }); report.merge(security.issues);
    const importMap = await this.importMap.inspect({ refresh: options.refresh === true }); report.merge(importMap.issues);

    const core = new SdspaManifest({ strict: false, maxRoutes: this.config.limits?.pages || 20_000, maxAssets: this.config.limits?.assets || 20_000 });
    for (const asset of assets) core.registerAsset(asset.id, SdspaAssetDefinition.from(asset).toJSON(), {}, { replace: true });
    for (const module of modules) core.registerModule(module.id, SdspaModuleDefinition.from(module).toJSON(), {}, { replace: true });
    for (const layout of layouts) core.registerLayout(layout.id, { ...layout, assets: layout.assets || [], modules: (layout.modules || []).map((item) => typeof item === 'string' ? item : item.id) }, { replace: true });
    for (const page of pages) for (const method of page.methods || ['GET']) core.register({ ...page, method, assets: page.assets || [], modules: (page.modules || []).map((item) => typeof item === 'string' ? item : item.id) }, { replace: true });

    // Cross-reference checks against compiled assets/modules/regions.
    const knownAssets = new Set(assets.map((item) => item.id)); const knownModules = new Set(modules.map((item) => item.id)); const knownRegions = new Set(regions.map((item) => item.id));
    for (const page of pages) {
      for (const asset of page.assets || []) if (!knownAssets.has(typeof asset === 'string' ? asset : asset.id)) report.error('SDSPA_PAGE_ASSET_UNKNOWN', `Page [${page.id}] references unknown asset.`, { page: page.id, asset: typeof asset === 'string' ? asset : asset.id });
      for (const module of page.modules || []) if (typeof module === 'string' && !knownModules.has(module) && !module.startsWith('#') && !module.startsWith('/')) report.error('SDSPA_PAGE_MODULE_UNKNOWN', `Page [${page.id}] references unknown module [${module}].`, { page: page.id, module });
      for (const region of page.regions || []) if (typeof region === 'string' && !knownRegions.has(region) && !region.startsWith('#') && !region.startsWith('.')) report.error('SDSPA_PAGE_REGION_UNKNOWN', `Page [${page.id}] references unknown region [${region}].`, { page: page.id, region });
    }

    const validation = report.toJSON();
    const coreSnapshot = core.snapshot();
    const { updatedAt: _coreUpdatedAt, fingerprint: _coreFingerprint, ...coreContract } = coreSnapshot;
    const deterministic = stableValue({ schemaVersion: SDSPA_STUDIO_SCHEMA_VERSION, studioVersion: SDSPA_STUDIO_VERSION, protocolVersion: SDSPA_PROTOCOL_VERSION, minimumProtocolVersion: SDSPA_MIN_PROTOCOL_VERSION, importMap: { buildId: importMap.buildId, hash: importMap.hash }, applications, pages, layouts, regions, modules, assets, forms, integrations, stories: await this.stories.list(), core: coreContract, moduleGraph, assetGraph, lifecycle, ownership, security, validation });
    const buildId = digest(deterministic);
    return deepFreeze({ ...deterministic, buildId, importMapBuildId: importMap.buildId, importMapHash: importMap.hash, generatedAt: new Date().toISOString() });
  }
}
export default SdspaManifestCompiler;
