'use strict';
import HttpEndpointDefinition from './HttpEndpointDefinition.js';
import { deepFreeze, parseDuration } from '../support/index.js';
export class HttpWebhookDefinition extends HttpEndpointDefinition { static kind='webhook'; static endpointKind='webhook'; static method='POST'; static signature=Object.freeze({required:true,header:'x-signature',timestampHeader:'x-timestamp',toleranceMs:300000,algorithm:'sha256'}); static idempotency=Object.freeze({required:true,header:'idempotency-key',ttlMs:86400000}); static describe(){const base=super.describe();return deepFreeze({...base,signature:{required:this.signature?.required!==false,header:String(this.signature?.header||'x-signature').toLowerCase(),timestampHeader:String(this.signature?.timestampHeader||'x-timestamp').toLowerCase(),toleranceMs:parseDuration(this.signature?.toleranceMs,300000,{min:1000}),algorithm:String(this.signature?.algorithm||'sha256')}});} }
export default HttpWebhookDefinition;
