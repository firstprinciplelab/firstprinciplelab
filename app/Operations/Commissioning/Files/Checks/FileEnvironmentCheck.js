'use strict';
import CommissioningCheck from '../../Contracts/CommissioningCheck.js';
import { fileRuntime, fail, pass, productionEnvironment } from '../Support/fileContext.js';
export default class FileEnvironmentCheck extends CommissioningCheck {
  constructor() { super({ id: 'files.environment', title: 'Secure file environment authority', modes: ['preflight','acceptance','crash','recovery'] }); }
  async run(context) {
    const runtime = fileRuntime(context); const production = productionEnvironment(context.config); const config = runtime.config; const violations=[];
    if (production && config.driver !== 'rawmongo') violations.push('metadata-driver-not-rawmongo');
    if (production && config.storageDriver === 'memory') violations.push('byte-store-is-memory');
    if (production && config.requireTransactions !== true) violations.push('transactions-not-required');
    if (production && config.scanning?.requireMalwareScanner !== true) violations.push('malware-scanner-not-required');
    if (production && config.worker?.autostart === true) violations.push('worker-autostart-inside-http-process');
    if (production && config.storageDriver === 'filesystem' && config.storage?.productionAcknowledged !== true) violations.push('filesystem-production-ack-missing');
    const secrets=[config.csrfSecret,config.uploadTokenSecret,config.downloadTokenSecret].filter(Boolean).map(String);
    if (production && secrets.some((value)=>value.length<32)) violations.push('short-purpose-secret');
    if (production && new Set(secrets).size !== secrets.length) violations.push('purpose-secret-reuse');
    const evidence={environment:context.config.environment,driver:config.driver,storageDriver:config.storageDriver,requireTransactions:config.requireTransactions,malwareScannerRequired:config.scanning?.requireMalwareScanner===true,workerAutostart:config.worker?.autostart===true,filesystemProductionAcknowledged:config.storage?.productionAcknowledged===true,configuredSecretPurposes:secrets.length,violations};
    return violations.length?fail('The secure file environment violates production authority.',evidence):pass('The secure file environment is consistent with the selected mode.',evidence);
  }
}
