'use strict';
import CommissioningCheck from '../../Contracts/CommissioningCheck.js';
import { fileRuntime, fail, pass } from '../Support/fileContext.js';
export default class FileWorkerHealthCheck extends CommissioningCheck{constructor(){super({id:'files.worker-health',title:'File-processing worker health',modes:['acceptance','crash','recovery']});}async run(context){const result=await fileRuntime(context).workerHealth.snapshot();return result.status==='UNHEALTHY'?fail('The file-processing worker or a required dependency is unhealthy.',result):pass(`File-processing worker health is ${result.status}.`,result);}}
