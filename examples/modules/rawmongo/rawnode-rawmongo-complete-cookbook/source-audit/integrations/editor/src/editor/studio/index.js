'use strict';

export { EditorStudioManager, createEditorStudio } from './EditorStudioManager.js';
export { EditorDefinition, EDITOR_DEFINITION_MODES } from './contracts/EditorDefinition.js';
export { EditorVariableContract } from './contracts/EditorVariableContract.js';
export { EditorWorkflowContract } from './contracts/EditorWorkflowContract.js';
export { EditorPublisherContract } from './contracts/EditorPublisherContract.js';
export { EditorBlockDefinition } from './contracts/EditorBlockDefinition.js';
export { EditorMarkDefinition } from './contracts/EditorMarkDefinition.js';
export { PublishedDocumentSnapshot } from './contracts/PublishedDocumentSnapshot.js';

export { EditorDefinitionCompiler } from './compiler/EditorDefinitionCompiler.js';
export { EditorManifestCompiler } from './compiler/EditorManifestCompiler.js';
export { EditorSchemaParityValidator } from './compiler/EditorSchemaParityValidator.js';
export { definitionFingerprint } from './compiler/EditorDefinitionFingerprint.js';

export { EditorDefinitionRegistry } from './registry/EditorDefinitionRegistry.js';
export { EditorStoryLoader } from './registry/EditorStoryLoader.js';
export { EditorManifestManager } from './registry/EditorManifestManager.js';

export { EditorRenderResult } from './rendering/EditorRenderResult.js';
export { EditorPreviewRenderer } from './rendering/EditorPreviewRenderer.js';
export { EditorPublishedRenderer } from './rendering/EditorPublishedRenderer.js';
export { EditorMarkdownAdapter } from './rendering/EditorMarkdownAdapter.js';

export { EditorPublicationIntegrity } from './publishing/EditorPublicationIntegrity.js';
export { EditorPublicationProjector } from './publishing/EditorPublicationProjector.js';
export { EditorPublicationRepository } from './publishing/EditorPublicationRepository.js';
export { EditorPublicationManager } from './publishing/EditorPublicationManager.js';

export { EditorCommentAnchor } from './comments/EditorCommentAnchor.js';
export { EditorCommentThread } from './comments/EditorCommentThread.js';
export { EditorMentionResolver } from './comments/EditorMentionResolver.js';
export { EditorCommentRepository } from './comments/EditorCommentRepository.js';
export { EditorCommentService } from './comments/EditorCommentService.js';

export { EditorConflictAnalyzer } from './collaboration/EditorConflictAnalyzer.js';
export { EditorPresenceService } from './collaboration/EditorPresenceService.js';
export { EditorReplayPlanner } from './collaboration/EditorReplayPlanner.js';
export { EditorSessionInspector } from './collaboration/EditorSessionInspector.js';

export { EditorDefinitionValidator } from './validation/EditorDefinitionValidator.js';
export { EditorVariableValidator } from './validation/EditorVariableValidator.js';
export { EditorDocumentValidator } from './validation/EditorDocumentValidator.js';
export { EditorPublicationValidator } from './validation/EditorPublicationValidator.js';
export { EditorLintReport } from './validation/EditorLintReport.js';

export { EditorCommandGuard } from './operations/EditorCommandGuard.js';
export { EditorIntegrityScanner } from './operations/EditorIntegrityScanner.js';
export { EditorRepairPlanner } from './operations/EditorRepairPlanner.js';
export { EditorPublicationOperations } from './operations/EditorPublicationOperations.js';

export { EditorPreviewManager } from './preview/EditorPreviewManager.js';
export { EditorStudioServer } from './preview/EditorStudioServer.js';
export { EditorGenerator } from './generation/EditorGenerator.js';
export { EditorStudioEventBridge } from './events/EditorStudioEventBridge.js';
export { EditorScenario } from './testing/EditorScenario.js';
export { EditorScenarioRunner } from './testing/EditorScenarioRunner.js';
export { EditorSnapshotManager } from './testing/EditorSnapshotManager.js';

export * from './errors/EditorStudioError.js';
export { createEditorStudioCommands, registerEditorStudioCommands, EditorStudioCommand } from './console/EditorStudioCommands.js';
export * from './support/index.js';

export { createEditorStudio as default } from './EditorStudioManager.js';
