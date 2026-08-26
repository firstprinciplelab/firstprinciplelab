'use strict';
const TRUE=new Set(['1','true','yes','on','enabled']);
const FALSE=new Set(['0','false','no','off','disabled']);
function bool(name,fallback=false){const value=process.env[name];if(value==null||value==='')return fallback;const normalized=String(value).trim().toLowerCase();if(TRUE.has(normalized))return true;if(FALSE.has(normalized))return false;return fallback;}
function int(name,fallback,min=0,max=Number.MAX_SAFE_INTEGER){const value=Number(process.env[name]);return Number.isSafeInteger(value)&&value>=min&&value<=max?value:fallback;}
function csv(name,fallback=[]){const value=process.env[name];return value==null||value===''?[...fallback]:[...new Set(String(value).split(',').map((entry)=>entry.trim()).filter(Boolean))];}
const production=['production','prod'].includes(String(process.env.APP_ENV||process.env.NODE_ENV||'').toLowerCase());
export default Object.freeze({
 enabled:bool('TCP_STUDIO_ENABLED',true),
 profile:process.env.TCP_STUDIO_PROFILE||(production?'production':'enterprise'),
 strict:bool('TCP_STUDIO_STRICT',true),
 failFast:bool('TCP_STUDIO_FAIL_FAST',production),
 discovery:bool('TCP_STUDIO_DISCOVERY',!production),
 discoveryPaths:csv('TCP_STUDIO_DISCOVERY_PATHS',['app/Tcp','resources/tcp-studio/definitions','resources/tcp-studio/stories','resources/tcp-studio/scenarios']),
 sourceDirectories:csv('TCP_STUDIO_SOURCE_DIRS',['app/Tcp','routes/tcp','resources/clients/tcp','resources/tcp-studio']),
 registerDefinitions:bool('TCP_STUDIO_REGISTER_DEFINITIONS',false),
 manifest:Object.freeze({path:process.env.TCP_STUDIO_MANIFEST_PATH||'storage/framework/tcp-studio/manifests/tcp-studio.json',required:bool('TCP_STUDIO_MANIFEST_REQUIRED',production),verifyOnBoot:bool('TCP_STUDIO_MANIFEST_VERIFY_ON_BOOT',production),requireSignature:bool('TCP_STUDIO_MANIFEST_REQUIRE_SIGNATURE',production)}),
 limits:Object.freeze({maxDefinitions:int('TCP_STUDIO_MAX_DEFINITIONS',10000,1),maxContractBytes:int('TCP_STUDIO_MAX_CONTRACT_BYTES',1048576,1024),maxManifestBytes:int('TCP_STUDIO_MAX_MANIFEST_BYTES',16777216,1024),maxIssues:int('TCP_STUDIO_MAX_ISSUES',2000,1),maxSourceBytes:int('TCP_STUDIO_MAX_SOURCE_BYTES',8388608,1024)}),
 lifecycle:Object.freeze({allowTransportStart:false,allowTransportAutoStart:false,allowControlPlaneListener:false,allowBackgroundAutoStart:false}),
});
