"use strict";
const {createHash,randomUUID}=require('node:crypto');const {setTimeout:delay}=require('node:timers/promises');const {PhoneValidationError}=require('../errors/index.cjs');
const BLOCKED=new Set(['__proto__','prototype','constructor']);
function isPlainObject(v){if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null}
function deepMerge(...sources){const out={};for(const s of sources){if(!isPlainObject(s))continue;for(const [k,v] of Object.entries(s)){if(BLOCKED.has(k))continue;if(isPlainObject(v))out[k]=deepMerge(out[k],v);else if(Array.isArray(v))out[k]=v.slice();else if(v!==undefined)out[k]=v}}return out}
function normalizeProviderName(v){return String(v||'').trim().toLowerCase().replace(/[\s_]+/g,'-')}
function normalizePhoneNumber(v,o={}){if(v==null)throw new PhoneValidationError('Recipient phone number is required.');const raw=String(v).trim();const n=raw.replace(/[\s().-]/g,'');if(o.strict&&!/^\+[1-9]\d{6,14}$/.test(n))throw new PhoneValidationError(`Invalid E.164 phone number: ${maskPhone(raw)}`,{code:'PHONE_INVALID_NUMBER'});const legacy=n.replace(/[^\d+]/g,'');if(!legacy)throw new PhoneValidationError('Recipient phone number contains no digits.');return legacy}
function normalizeMessageText(v,o={}){if(v==null)throw new PhoneValidationError('Message text is required.');let text=String(v);if(o.legacyScriptStrip!==false)text=text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');text=text.replace(/\u0000/g,'').trim();if(!text)throw new PhoneValidationError('Message text cannot be empty.');const bytes=Buffer.byteLength(text);if(o.maxBytes>0&&bytes>o.maxBytes)throw new PhoneValidationError(`Message exceeds ${o.maxBytes} bytes.`,{code:'PHONE_MESSAGE_TOO_LARGE',details:{bytes,maxBytes:o.maxBytes}});return text}
function maskPhone(v){const input=String(v||''),digits=input.replace(/\D/g,'');if(digits.length<=4)return '*'.repeat(digits.length||1);return `${input.trim().startsWith('+')?'+':''}${'*'.repeat(Math.max(2,digits.length-4))}${digits.slice(-4)}`}
function fingerprint(v,l=16){return createHash('sha256').update(String(v??'')).digest('hex').slice(0,l)}
function safeError(e){return e?{name:e.name||'Error',code:e.code||null,message:String(e.message||e),status:e.status||null,retryable:e.retryable===true,ambiguous:e.ambiguous===true,provider:e.provider||null,providerCode:e.providerCode||null,requestId:e.requestId||null}:null}
function createId(prefix='msg'){return `${prefix}_${randomUUID()}`}
function parseTime(v,f=null){if(v==null||v==='')return f;if(v instanceof Date)return v.getTime();const n=Number(v);if(Number.isFinite(n))return n;const p=Date.parse(String(v));return Number.isFinite(p)?p:f}
function throwIfAborted(s){if(s?.aborted){const e=s.reason instanceof Error?s.reason:new Error('Operation aborted.');e.code||='ABORT_ERR';throw e}}
async function sleep(ms,signal){if(!Number.isFinite(ms)||ms<=0)return;throwIfAborted(signal);await delay(ms,undefined,{signal,ref:true})}
function clamp(v,min,max){return Math.max(min,Math.min(max,v))}
function serializeForStore(v){if(v===undefined)return undefined;const encoded=JSON.stringify(v,(_k,x)=>x instanceof Date?x.toISOString():typeof x==='bigint'?String(x):x instanceof Error?safeError(x):x);return encoded===undefined?undefined:JSON.parse(encoded)}
module.exports={isPlainObject,deepMerge,normalizeProviderName,normalizePhoneNumber,normalizeMessageText,maskPhone,fingerprint,safeError,createId,parseTime,throwIfAborted,sleep,clamp,serializeForStore};
