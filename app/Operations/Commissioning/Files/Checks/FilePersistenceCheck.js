'use strict';
import CommissioningCheck from '../../Contracts/CommissioningCheck.js';
import { fileRuntime, fail, pass, productionEnvironment } from '../Support/fileContext.js';
const REQUIRED=Object.freeze(['assets','versions','grants','downloadIntents','acknowledgements','handoffs','audit','outbox','workers','operationsAudit','storageSnapshots']);
export default class FilePersistenceCheck extends CommissioningCheck {
 constructor(){super({id:'files.persistence',title:'File metadata persistence',modes:['preflight','acceptance','crash','recovery']});}
 async run(context){const runtime=fileRuntime(context);const diagnostics=await runtime.repository.diagnostics();const missing=REQUIRED.filter((name)=>!Object.prototype.hasOwnProperty.call(diagnostics,name));const wrongDriver=(productionEnvironment(context.config)||context.config.mode!=='preflight')&&runtime.config.driver!=='rawmongo';const evidence={repository:runtime.repository.constructor.name,driver:runtime.config.driver,requireTransactions:runtime.config.requireTransactions,collections:diagnostics,missing,wrongDriver};return missing.length||wrongDriver?fail('Durable file metadata authority is incomplete.',evidence,['Apply the v0.13.1 migration.','Bind FileRuntime to RawMongo.']):pass('File metadata persistence exposes the required authority.',evidence);}
}
