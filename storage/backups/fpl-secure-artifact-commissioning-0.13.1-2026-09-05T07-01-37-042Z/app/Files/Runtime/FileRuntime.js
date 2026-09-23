'use strict';

import fileConfig from '#configs/files.js';
import MemoryFileRepository from '../Persistence/MemoryFileRepository.js';
import RawMongoFileRepository from '../Persistence/RawMongoFileRepository.js';
import MemoryFileStore from '../Storage/MemoryFileStore.js';
import FilesystemFileStore from '../Storage/FilesystemFileStore.js';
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
import StudioArtifactWorkflowRuntime from '#app/Studio/Artifacts/Runtime/StudioArtifactWorkflowRuntime.js';
import StudioArtifactService from '#app/Studio/Artifacts/Services/StudioArtifactService.js';
import HandoffPackageService from '#app/Studio/Artifacts/Services/HandoffPackageService.js';

let runtimePromise = null;

function bindings(institutional) {
  return institutional?.bindings || institutional || {};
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
        })
        : new MemoryFileRepository()
    );

    const store = options.store || (
      config.storageDriver === 'filesystem'
        ? new FilesystemFileStore(config.storage)
        : new MemoryFileStore()
    );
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
    downloads.store = store;
    const artifacts = new StudioArtifactService({
      repository, uploads, downloads, workflow, access, classification, studio,
    });
    const handoffs = new HandoffPackageService({ repository, store, uploads, studio });
    const retention = new FileRetentionService({ repository, store, workflow });
    const worker = new FileProcessingWorker({
      repository, lifecycle, handoffs, retention, config: config.worker,
    });

    const runtime = Object.freeze({
      config, database, events, studio, repository, store, classification,
      typePolicy, preview, scanners, workflow, access, uploads, lifecycle,
      downloads, artifacts, handoffs, retention, worker,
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
