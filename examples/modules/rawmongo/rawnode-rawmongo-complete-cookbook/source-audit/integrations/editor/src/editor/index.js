'use strict';

// Compatibility exports retained.
export { EditorServiceProvider } from './EditorServiceProvider.js';
export { createEditorId, EditorIdGenerator } from './core/uid.js';
export { escapeHtml, escapeAttr, safeUrl, escapeScriptText, setDefaultEditorSecurityPolicy } from './core/escape.js';
export { EditorSchema, createDefaultEditorSchema, mergeAdjacentEditorLeaves, getEditorChildrenText } from './core/Schema.js';
export { createEditorDocument, normalizeEditorDocument, cloneEditorDocument, getEditorPlainText, editorDocumentIdentity } from './core/Document.js';
export { normalizeEditorOperation, applyEditorOperation, applyEditorOperationDetailed, VALID_EDITOR_OPERATIONS } from './core/Operation.js';
export { EditorEngine } from './core/EditorEngine.js';
export { HtmlRenderer } from './renderers/HtmlRenderer.js';
export { EditorRepository } from './storage/EditorRepository.js';
export { RawMongoEditorRepository } from './storage/RawMongoEditorRepository.js';
export { configureRawMongoRuntime, rawMongoAvailable, requireRawMongo, rawMongoLoadError, rawMongoRuntimeDiagnostics } from './storage/RawMongoRuntime.js';
export { RawMongoEditorHistoryRepository } from './storage/RawMongoEditorHistoryRepository.js';
export { EditorRealtimeBridge } from './realtime/EditorRealtimeBridge.js';
export { EditorController, editorContextFromRequest } from './http/EditorController.js';
export { registerEditorRoutes } from './http/routes.js';
export { MakeEditorBlockCommand } from './console/MakeEditorBlockCommand.js';

// Additive enterprise exports.
export * from './core/EditorError.js';
export * from './core/Limits.js';
export { createEditorConfig, validateEditorConfig, editorConfigDefaults, EDITOR_CONFIG_PROFILES } from './config/EditorConfig.js';
export { EditorSecurityPolicy, TrustedEditorHtml, createEditorSecurityPolicy } from './security/EditorSecurityPolicy.js';
export { EditorAuthorizer, EDITOR_ACTIONS } from './security/EditorAuthorizer.js';
export { EditorRateLimiter } from './security/EditorRateLimiter.js';
export { EditorHistoryRepository } from './storage/EditorHistoryRepository.js';
export { EditorOutboxRepository } from './storage/EditorOutboxRepository.js';
export { RawMongoEditorOutboxRepository } from './storage/RawMongoEditorOutboxRepository.js';
export { EditorCacheRepository } from './storage/EditorCacheRepository.js';
export { EditorUnitOfWork } from './application/EditorUnitOfWork.js';
export { EditorOutboxWorker } from './application/EditorOutboxWorker.js';
export { EditorManager, EditorDocumentHandle } from './application/EditorManager.js';
export { createEditorContext, editorContextKey } from './application/EditorContext.js';
export { EditorProtocol, EDITOR_PROTOCOL_VERSIONS } from './protocol/EditorProtocol.js';
export { PlainTextRenderer } from './renderers/PlainTextRenderer.js';
export { MarkdownRenderer } from './renderers/MarkdownRenderer.js';
export { JsonRenderer } from './renderers/JsonRenderer.js';
export { RevisionService } from './history/RevisionService.js';
export { DiffService } from './history/DiffService.js';
export { EditorMetrics } from './observability/EditorMetrics.js';
export { EditorAudit } from './observability/EditorAudit.js';
export { EditorHealth } from './observability/EditorHealth.js';
export { ConnectionRegistry } from './realtime/ConnectionRegistry.js';
export { EditorRequestReader, requestHeader } from './http/EditorRequestReader.js';
export { editorEtag, parseEditorEtag, sendJson, sendHtml, sendEditorError } from './http/EditorResponse.js';
export { MakeEditorMarkCommand } from './console/MakeEditorMarkCommand.js';
export { EditorDoctorCommand } from './console/EditorDoctorCommand.js';
export { EditorInspectCommand } from './console/EditorInspectCommand.js';
export { EditorHistoryCommand } from './console/EditorHistoryCommand.js';
export { EditorRestoreCommand } from './console/EditorRestoreCommand.js';
export { EditorExportCommand } from './console/EditorExportCommand.js';
export { EditorImportCommand } from './console/EditorImportCommand.js';
export { EditorMigrateSchemaCommand } from './console/EditorMigrateSchemaCommand.js';
export { EditorCompactCommand } from './console/EditorCompactCommand.js';
export { EditorPruneCommand } from './console/EditorPruneCommand.js';
export { MakeEditorPolicyCommand } from './console/MakeEditorPolicyCommand.js';
export { MemoryEditorRepository } from './testing/MemoryEditorRepository.js';
export { MemoryEditorHistoryRepository } from './testing/MemoryEditorHistoryRepository.js';
export { MemoryEditorOutboxRepository } from './testing/MemoryEditorOutboxRepository.js';
export { FakeClock } from './testing/FakeClock.js';
export { DeterministicEditorIdGenerator } from './testing/DeterministicEditorIdGenerator.js';
export { FakeEditorTransport, FakeEditorSocket } from './testing/FakeEditorTransport.js';
export { EditorFactory, createEditorTestHarness } from './testing/EditorFactory.js';
export { EditorAssertions } from './testing/EditorAssertions.js';


// RawNode Editor Studio — additive definition, publishing, review, and DX layer.
export * from './studio/index.js';
