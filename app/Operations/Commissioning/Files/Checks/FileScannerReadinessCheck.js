'use strict';
import CommissioningCheck from '../../Contracts/CommissioningCheck.js';
import { fileRuntime, fail, pass } from '../Support/fileContext.js';
export default class FileScannerReadinessCheck extends CommissioningCheck{constructor(){super({id:'files.scanner-readiness',title:'File scanner readiness',modes:['preflight','acceptance','crash','recovery']});}async run(context){const runtime=fileRuntime(context);const result=await runtime.scanners.health();const required=runtime.config.scanning?.requireMalwareScanner===true;return required&&result.status!=='HEALTHY'?fail('A required malware scanner is not healthy.',{required,result}):pass('Configured file scanners are ready for the selected policy.',{required,result});}}
