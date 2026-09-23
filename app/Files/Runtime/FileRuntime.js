'use strict';

import fileConfig from '#configs/files.js';
import MemoryFileRepository from '../Persistence/MemoryFileRepository.js';
import RawMongoFileRepository from '../Persistence/RawMongoFileRepository.js';
import MemoryFileStore from '../Storage/MemoryFileStore.js';
import FilesystemFileStore from '../Storage/FilesystemFileStore.js';
import ObjectStorageFileStore from '../Storage/ObjectStorageFileStore.js';
import FileCsrf from '../Security/FileCsrf.js';
import UploadIntentTokenService from '../Security/UploadIntentTokenService.js';
import DownloadIntentTokenService from '../Security/DownloadIntentTokenService.js';
import FileTypePolicy from '../Security/FileTypePolicy.js';
import FilePreviewPolicy from '../Security/FilePreviewPolicy.js';
import FileClassificationPolicy from '../Security/FileClassificationPolicy.js';
import ScannerRegistry from '../Scanning/ScannerRegistry.js';
import ContentPolicyScanner from '../Scanning/ContentPolicyScanner.js';
import ClamAvScanner from '../Scanning/ClamAvScanner.js';
import FileAccessPolicy from '../Authorization/FileAccessPolicy.js';
import FileUploadService from '../Services/FileUploadService.js';
import FileLifecycleService from '../Services/FileLifecycleService.js';
import FileDownloadService from '../Services/FileDownloadService.js';
import FileRetentionService from '../Services/FileRetentionService.js';
import FileProcessingWorker from '../Outbox/FileProcessingWorker.js';
import FileCapacityPolicy from '../Operations/FileCapacityPolicy.js';
import StorageInventory from '../Operations/StorageInventory.js';
import StorageReconciler from '../Operations/StorageReconciler.js';
import QuarantineMaintenanceService from '../Operations/QuarantineMaintenanceService.js';
import FileOutboxOperationsService from '../Operations/FileOutboxOperationsService.js';
import FileRecoveryReadinessService from '../Operations/FileRecoveryReadinessService.js';
import FileOperationsService from '../Operations/FileOperationsService.js';
import FileWorkerHealthService from '../Operations/FileWorkerHealthService.js';
import TarGzipVerifier from '../Handoff/TarGzipVerifier.js';
import StudioArtifactWorkflowRuntime from '#app/Studio/Artifacts/Runtime/StudioArtifactWorkflowRuntime.js';
import StudioArtifactService from '#app/Studio/Artifacts/Services/StudioArtifactService.js';
import HandoffPackageService from '#app/Studio/Artifacts/Services/HandoffPackageService.js';
import { FileConfigurationError } from '../Errors/FileErrors.js';

let runtimePromise = null;

function bindings(institutional) {
  return institutional?.bindings || institutional || {};
}

function resolveObjectStoreAdapter(options, institutional, studio) {
  return options.objectStoreAdapter
    || options.objectStore
    || bindings(institutional).fileObjectStore
    || bindings(institutional).objectStore
    || studio?.fileObjectStore
    || studio?.objectStore
    || null;
}

function createStore(config, options, institutional, studio) {
  if (options.store) return options.store;
  if (config.storageDriver === 'filesystem') return new FilesystemFileStore(config.storage);
  if (config.storageDriver === 'object') {
    const adapter = resolveObjectStoreAdapter(options, institutional, studio);
    if (!adapter) {
      throw new FileConfigurationError(
        'Object file storage requires an application-provided ObjectStoreAdapter.',
      );
    }
    return new ObjectStorageFileStore(adapter, {
      namespace: config.storage.objectNamespace,
      quarantineNamespace: config.storage.objectQuarantineNamespace,
    });
  }
  return new MemoryFileStore();
}

export async function bootFirstPrincipleLabFiles(options = {}) {
  if (runtimePromise && options.force !== true) return runtimePromise;
  runtimePromise = (async () => {
    const config = { ...fileConfig, ...(options.config || {}) };
    const studio = options.studio || await (
      await import('#app/Studio/Runtime/StudioRuntime.js')
    ).getFirstPrincipleLabStudio();
    const institutional = options.institutional || studio.institutional;
    const database = options.database || studio.database || bindings(institutional).database || null;
    const events = options.events || bindings(institutional).events || institutional?.events || null;
    const identity = options.identity || institutional?.identity || institutional?.service || null;

    const repository = options.repository || (
      config.driver === 'rawmongo'
        ? new RawMongoFileRepository(database, {
          requireTransactions: config.requireTransactions,
          assetsCollection: config.collections.assets,
          versionsCollection: config.collections.versions,
          grantsCollection: config.collections.grants,
          downloadIntentsCollection: config.collections.downloadIntents,
          acknowledgementsCollection: config.collections.acknowledgements,
          handoffsCollection: config.collections.handoffs,
          auditCollection: config.collections.audit,
          outboxCollection: config.collections.outbox,
          workersCollection: config.collections.workers,
          operationsAuditCollection: config.collections.operationsAudit,
          storageSnapshotsCollection: config.collections.storageSnapshots,
        })
        : new MemoryFileRepository()
    );

    const store = createStore(config, options, institutional, studio);
    await store.ready?.();

    const classification = new FileClassificationPolicy(config.classification);
    const typePolicy = new FileTypePolicy(config.typePolicy);
    const preview = new FilePreviewPolicy(config.preview);
    const scanners = new ScannerRegistry({
      requireMalwareScanner: config.scanning.requireMalwareScanner,
    });
    if (config.scanning.contentPolicy) scanners.register(new ContentPolicyScanner());
    if (config.scanning.clamav.enabled) {
      scanners.register(new ClamAvScanner({
        ...config.scanning.clamav,
        required: config.scanning.requireMalwareScanner,
      }));
    }
    scanners.assertReady();

    const workflow = new StudioArtifactWorkflowRuntime({
      workflowRepository: studio.workflowRepository,
      fileRepository: repository,
      classification,
      events,
    });
    await workflow.boot();

    const access = new FileAccessPolicy();
    const uploads = new FileUploadService({
      repository, store,
      tokens: new UploadIntentTokenService(
        config.uploadTokenSecret || 'development-file-upload-token-secret-change-me',
        { ttlMs: config.upload.intentTtlMs },
      ),
      workflow, config, studio,
    });
    const lifecycle = new FileLifecycleService({
      repository, store, typePolicy, previewPolicy: preview,
      classification, scanners, workflow,
    });
    const downloads = new FileDownloadService({
      repository, store,
      tokens: new DownloadIntentTokenService(
        config.downloadTokenSecret || 'development-file-download-token-secret-change-me',
        { ttlMs: config.download.ttlMs },
      ),
      access, preview, config,
    });
    const artifacts = new StudioArtifactService({
      repository, uploads, downloads, workflow, access, classification, studio,
    });
    const handoffVerifier = new TarGzipVerifier({
      maxEntries: config.handoff?.maxEntries,
      maxManifestBytes: config.handoff?.maxManifestBytes,
      maxExpandedBytes: config.handoff?.maxExpandedBytes,
    });
    const handoffs = new HandoffPackageService({
      repository, store, uploads, studio, verifier: handoffVerifier,
    });
    const retention = new FileRetentionService({ repository, store, workflow });

    const capacityPolicy = new FileCapacityPolicy({
      warningPercent: config.operations.capacityWarningPercent,
      criticalPercent: config.operations.capacityCriticalPercent,
      minimumFreeBytes: config.operations.minimumFreeBytes,
    });
    const inventory = new StorageInventory({
      repository, store, maxItems: config.operations.inventoryLimit,
    });
    const reconciler = new StorageReconciler({
      repository, store, inventory,
      maxItems: config.operations.inventoryLimit,
      quarantineMaxAgeMs: config.operations.quarantineMaxAgeMs,
    });
    const quarantine = new QuarantineMaintenanceService({ reconciler });
    const workerHealth = new FileWorkerHealthService({
      repository, store, scanners, capacityPolicy,
      heartbeatTtlMs: config.worker.healthTtlMs,
    });
    const outboxOperations = new FileOutboxOperationsService({
      repository,
      identity,
      reasonMinimum: config.operations.replayReasonMinimum,
      maxReplays: config.operations.maxReplays,
    });
    const recovery = new FileRecoveryReadinessService({ repository, store, reconciler });
    const operations = new FileOperationsService({
      health: workerHealth,
      reconciler,
      quarantine,
      outbox: outboxOperations,
      recovery,
      repository,
    });

    const worker = new FileProcessingWorker({
      repository, lifecycle, handoffs, retention,
      health: workerHealth,
      config: config.worker,
      failureInjector: options.failureInjector,
    });

    const runtime = Object.freeze({
      config, database, events, institutional, identity, studio,
      repository, store, classification, typePolicy, preview, scanners,
      workflow, access, uploads, lifecycle, downloads, artifacts,
      handoffVerifier, handoffs, retention, capacityPolicy, inventory,
      reconciler, quarantine, workerHealth, outboxOperations, recovery,
      operations, worker,
      csrf: new FileCsrf(config.csrfSecret || 'development-file-csrf-secret-change-me'),
    });
    if (config.worker.autostart) void worker.start();
    return runtime;
  })();
  return runtimePromise;
}

export async function getFileRuntime(options = {}) {
  return bootFirstPrincipleLabFiles(options);
}

export function resetFileRuntime() { runtimePromise = null; }
