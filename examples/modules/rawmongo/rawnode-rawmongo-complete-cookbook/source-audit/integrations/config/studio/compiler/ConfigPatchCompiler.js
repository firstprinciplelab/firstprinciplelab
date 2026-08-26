'use strict';

import crypto from 'node:crypto';
import { assertSafePath, cloneSafe, hmacSha256, parseDuration, safeEqualHex, sha256, stableStringify } from '../support/index.js';

export class ConfigPatchCompiler {
  constructor(options={}){this.maxOperations=Math.max(1,Number(options.maxOperations)||1000);this.maxBytes=Math.max(1,Number(options.maxBytes)||1048576);this.ttlMs=parseDuration(options.ttl||'15m',900000);}
  compile(input={}){const operations=(input.operations||[]).map((operation)=>{const op=String(operation?.op||'');if(!['set','merge','delete'].includes(op))throw new TypeError(`Unsupported config patch operation [${op}].`);return{op,path:assertSafePath(operation.path,'Patch path'),value:op==='delete'?undefined:cloneSafe(operation.value)};});if(operations.length>this.maxOperations)throw new RangeError(`Config patch exceeds ${this.maxOperations} operations.`);const now=Number(input.issuedAt)||Date.now();const payload={schemaVersion:1,id:String(input.id||`patch-${crypto.randomBytes(12).toString('hex')}`),environment:String(input.environment||process.env.APP_ENV||process.env.NODE_ENV||'development'),sequence:Number(input.sequence)||0,nonce:String(input.nonce||crypto.randomBytes(16).toString('hex')),baseHash:input.baseHash==null?null:String(input.baseHash),operations,reason:input.reason==null?null:String(input.reason),actor:input.actor==null?null:String(input.actor),issuedAt:now,expiresAt:Number(input.expiresAt)||now+this.ttlMs,metadata:cloneSafe(input.metadata||{})};const canonical=stableStringify(payload);if(Buffer.byteLength(canonical)>this.maxBytes)throw new RangeError(`Config patch exceeds ${this.maxBytes} bytes.`);return{...payload,digest:sha256(canonical)};}
  sign(patch,key,keyId='primary'){const unsigned={...patch};delete unsigned.signature;delete unsigned.keyId;return{...unsigned,keyId:String(keyId),signature:hmacSha256(key,stableStringify(unsigned))};}
  verify(patch,key){if(!patch?.signature)return{ok:false,reason:'missing-signature'};const unsigned={...patch},signature=patch.signature;delete unsigned.signature;delete unsigned.keyId;const expected=hmacSha256(key,stableStringify(unsigned));return{ok:safeEqualHex(signature,expected),expectedDigest:expected};}
}
export default ConfigPatchCompiler;
