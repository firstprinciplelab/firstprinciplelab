'use strict';
export * from './support/index.js';
export * from './errors/SdspaStudioError.js';
export * from './contracts/SdspaVariableContract.js';
export * from './contracts/SdspaApplicationDefinition.js';
export * from './contracts/SdspaPageDefinition.js';
export * from './contracts/SdspaLayoutDefinition.js';
export * from './contracts/SdspaRegionDefinition.js';
export * from './contracts/SdspaModuleDefinition.js';
export * from './contracts/SdspaAssetDefinition.js';
export * from './contracts/SdspaFormDefinition.js';
export * from './contracts/SdspaIntegrationDefinition.js';
export * from './contracts/SdspaStoryDefinition.js';
export * from './routing/registerSdspaPage.js';
export * from './registry/SdspaDefinitionRegistry.js';
export * from './registry/SdspaStoryLoader.js';
export * from './analysis/SdspaDependencyGraph.js';
export * from './analysis/SdspaAssetGraph.js';
export * from './analysis/SdspaRegionAnalyzer.js';
export * from './analysis/SdspaLifecycleAnalyzer.js';
export * from './analysis/SdspaOwnershipAnalyzer.js';
export * from './analysis/SdspaSecurityScanner.js';
export * from './analysis/SdspaBuildCompatibilityAnalyzer.js';
export * from './analysis/SdspaImportMapInspector.js';
export * from './validation/SdspaLintReport.js';
export * from './validation/SdspaApplicationValidator.js';
export * from './validation/SdspaPageValidator.js';
export * from './validation/SdspaLayoutValidator.js';
export * from './validation/SdspaRegionValidator.js';
export * from './validation/SdspaModuleValidator.js';
export * from './validation/SdspaVariableValidator.js';
export * from './compiler/SdspaManifestCompiler.js';
export * from './manifest/SdspaStudioManifestValidator.js';
export * from './manifest/SdspaStudioManifestManager.js';
export * from './generation/SdspaPresetRegistry.js';
export * from './generation/SdspaArtifactPath.js';
export * from './generation/SdspaTemplates.js';
export * from './generation/SdspaGenerator.js';
export * from './preview/SdspaPreviewManager.js';
export * from './preview/SdspaStudioServer.js';
export * from './testing/SdspaScenario.js';
export * from './testing/SdspaScenarioRunner.js';
export * from './testing/SdspaSnapshotManager.js';
export * from './diagnostics/SdspaNavigationDiagnostics.js';
export * from './diagnostics/SdspaLifecycleDiagnostics.js';
export * from './diagnostics/SdspaAssetDiagnostics.js';
export * from './diagnostics/SdspaHeadDiagnostics.js';
export * from './diagnostics/SdspaRegionDiagnostics.js';
export * from './diagnostics/SdspaIntegrationDiagnostics.js';
export * from './diagnostics/SdspaProtocolDiagnostics.js';
export * from './events/SdspaStudioEventBridge.js';
export * from './console/index.js';
export * from './SdspaStudioManager.js';

import { createSdspaStudio } from './SdspaStudioManager.js';
import { createSdspaStudioCommands } from './console/SdspaStudioCommands.js';
import { bindService, registerNamespace, resolveService, tagService } from './support/index.js';

function commandRegistered(app, name) {
  const registry = resolveService(app, ['console.registry', 'command.registry'], null);
  try { return Boolean(registry?.has?.(name) || registry?.resolve?.(name)); } catch { return false; }
}

export function installSdspaStudio(app, options = {}) {
  if (!app) return null;
  const existing = resolveService(app, ['sdspa.studio', 'sdspa.studio.manager'], null);
  if (existing) return existing;
  const manager = createSdspaStudio({ app, ...options });
  bindService(app, 'sdspa.studio', manager);
  bindService(app, 'sdspa.studio.manager', manager);
  bindService(app, 'sdspa.studio.registry', manager.registry);
  bindService(app, 'sdspa.studio.stories', manager.stories);
  bindService(app, 'sdspa.studio.presets', manager.presets);
  bindService(app, 'sdspa.studio.manifest', manager.manifest);
  bindService(app, 'sdspa.studio.generator', manager.generator);
  bindService(app, 'sdspa.studio.preview', manager.preview);
  bindService(app, 'sdspa.studio.diagnostics', manager.diagnostics);
  registerNamespace(app, 'sdspa', { label: 'SDSPA Studio', description: 'Server-driven applications, pages, layouts, regions, modules, assets, lifecycle, manifests, and diagnostics', order: 175 });
  for (const command of createSdspaStudioCommands({ manager })) {
    if (commandRegistered(app, command.name)) continue;
    const key = `command.sdspa-studio.${command.name.replaceAll(':', '.')}`;
    if (bindService(app, key, command)) tagService(app, key, 'console.command', 'sdspa.command', 'sdspa.studio.command');
  }
  if (typeof app.sdspaStudio !== 'function') {
    try { Object.defineProperty(app, 'sdspaStudio', { configurable: true, value: () => manager }); } catch {}
  }
  if (typeof app.sdspaManifest !== 'function') {
    try { Object.defineProperty(app, 'sdspaManifest', { configurable: true, value: () => manager.manifest }); } catch {}
  }
  return manager;
}
export default createSdspaStudio;

