'use strict';

export * from './support/index.js';
export * from './errors/LiveStudioError.js';
export * from './contracts/LiveVariableContract.js';
export * from './contracts/LiveComponentDefinition.js';
export * from './contracts/LiveApplicationDefinition.js';
export * from './contracts/LiveFormDefinition.js';
export * from './contracts/LivePageDefinition.js';
export * from './contracts/LiveLayoutDefinition.js';
export * from './contracts/LiveStoryDefinition.js';
export * from './registry/LiveDefinitionRegistry.js';
export * from './registry/LiveStoryLoader.js';
export * from './analysis/LiveActionAnalyzer.js';
export * from './analysis/LiveTreeAnalyzer.js';
export * from './analysis/LiveSecurityScanner.js';
export * from './analysis/LiveDependencyGraph.js';
export * from './analysis/LiveOwnershipAnalyzer.js';
export * from './compiler/LivePropsCompiler.js';
export * from './compiler/LiveViewContractCompiler.js';
export * from './compiler/LiveComponentCompiler.js';
export * from './compiler/LiveManifestCompiler.js';
export * from './validation/LiveLintReport.js';
export * from './validation/LiveComponentValidator.js';
export * from './validation/LiveFormValidator.js';
export * from './validation/LivePageValidator.js';
export * from './validation/LiveVariableValidator.js';
export * from './manifest/LiveManifestManager.js';
export * from './manifest/LiveManifestValidator.js';
export * from './generation/LivePresetRegistry.js';
export * from './generation/LiveTemplates.js';
export * from './generation/LiveGenerator.js';
export * from './preview/LivePreviewManager.js';
export * from './preview/LiveStudioServer.js';
export * from './testing/LiveScenario.js';
export * from './testing/LiveScenarioRunner.js';
export * from './testing/LiveSnapshotManager.js';
export * from './diagnostics/LiveStateDiagnostics.js';
export * from './diagnostics/LiveSchedulerDiagnostics.js';
export * from './diagnostics/LiveResumeDiagnostics.js';
export * from './diagnostics/LiveDeliveryDiagnostics.js';
export * from './diagnostics/LiveClusterDiagnostics.js';
export * from './events/LiveStudioEventBridge.js';
export * from './console/index.js';
export * from './LiveStudioManager.js';

import { createLiveStudio } from './LiveStudioManager.js';
import { createLiveStudioCommands } from './console/LiveStudioCommands.js';
import { bindService, registerNamespace, resolveService, tagService } from './support/index.js';

function commandRegistered(app, name) {
  const registry = resolveService(app, ['console.registry', 'command.registry'], null);
  try { return Boolean(registry?.has?.(name) || registry?.resolve?.(name)); } catch { return false; }
}

export function installLiveStudio(app, options = {}) {
  if (!app) return null;
  const existing = resolveService(app, ['live.studio', 'live.studio.manager'], null);
  if (existing) return existing;
  const manager = createLiveStudio({ app, ...options });
  bindService(app, 'live.studio', manager);
  bindService(app, 'live.studio.manager', manager);
  bindService(app, 'live.studio.registry', manager.registry);
  bindService(app, 'live.studio.stories', manager.stories);
  bindService(app, 'live.studio.manifest', manager.manifest);
  bindService(app, 'live.studio.generator', manager.generator);
  bindService(app, 'live.studio.preview', manager.preview);
  bindService(app, 'live.studio.diagnostics', manager.diagnostics);
  registerNamespace(app, 'live', {
    label: 'Live Studio',
    description: 'Server-authoritative components, forms, pages, SDSPA, collaboration, state, and diagnostics',
    order: 180,
  });
  for (const command of createLiveStudioCommands({ manager })) {
    if (commandRegistered(app, command.name)) continue;
    const key = `command.live-studio.${command.name.replaceAll(':', '.')}`;
    if (bindService(app, key, command)) tagService(app, key, 'console.command');
  }
  if (typeof app.liveStudio !== 'function') {
    try { Object.defineProperty(app, 'liveStudio', { configurable: true, value: () => manager }); } catch {}
  }
  return manager;
}

export default createLiveStudio;
