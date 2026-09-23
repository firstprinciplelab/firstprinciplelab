'use strict';
import FileEnvironmentCheck from './Checks/FileEnvironmentCheck.js';
import FilePersistenceCheck from './Checks/FilePersistenceCheck.js';
import FileStorageReadinessCheck from './Checks/FileStorageReadinessCheck.js';
import FileScannerReadinessCheck from './Checks/FileScannerReadinessCheck.js';
import FileWorkerHealthCheck from './Checks/FileWorkerHealthCheck.js';
import FileStorageReconciliationCheck from './Checks/FileStorageReconciliationCheck.js';
import FileStreamingAcceptanceCheck from './Checks/FileStreamingAcceptanceCheck.js';
import FileWorkerCrashRecoveryCheck from './Checks/FileWorkerCrashRecoveryCheck.js';
import ClientFileIsolationCheck from './Checks/ClientFileIsolationCheck.js';
import DownloadIntentSecurityCheck from './Checks/DownloadIntentSecurityCheck.js';
import HandoffIntegrityCheck from './Checks/HandoffIntegrityCheck.js';
import FileRecoveryReadinessCheck from './Checks/FileRecoveryReadinessCheck.js';
export const FILE_ARTIFACT_ACCEPTANCE_CHECKS=Object.freeze([FileEnvironmentCheck,FilePersistenceCheck,FileStorageReadinessCheck,FileScannerReadinessCheck,FileWorkerHealthCheck,FileStorageReconciliationCheck,FileStreamingAcceptanceCheck,FileWorkerCrashRecoveryCheck,ClientFileIsolationCheck,DownloadIntentSecurityCheck,HandoffIntegrityCheck,FileRecoveryReadinessCheck]);
export function createFileArtifactAcceptanceChecks(){return FILE_ARTIFACT_ACCEPTANCE_CHECKS.map((Check)=>new Check());}
export default createFileArtifactAcceptanceChecks;
