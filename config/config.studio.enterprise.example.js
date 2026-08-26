'use strict';
const TRUE=new Set(['1','true','yes','on','enabled']);
const FALSE=new Set(['0','false','no','off','disabled']);
const bool=(name,fallback=false)=>{const value=process.env[name];if(value==null||value==='')return fallback;const normalized=String(value).trim().toLowerCase();if(TRUE.has(normalized))return true;if(FALSE.has(normalized))return false;return fallback;};
const int=(name,fallback,min=0,max=Number.MAX_SAFE_INTEGER)=>{const value=Number(process.env[name]);return Number.isSafeInteger(value)&&value>=min&&value<=max?value:fallback;};
export default Object.freeze({
  enabled:bool('CONFIG_STUDIO_ENABLED',true),
  profile:process.env.CONFIG_STUDIO_PROFILE||'enterprise',
  coverageMode:process.env.CONFIG_STUDIO_COVERAGE_MODE||'managed',
  strict:bool('CONFIG_STUDIO_STRICT',true),
  requireCompleteCoverage:bool('CONFIG_STUDIO_REQUIRE_COMPLETE_COVERAGE',false),
  definitionsPath:process.env.CONFIG_STUDIO_DEFINITIONS_PATH||'app/Config/Definitions',
  manifest:Object.freeze({path:process.env.CONFIG_STUDIO_MANIFEST_PATH||'storage/framework/config-studio/manifests/config-studio.json',required:bool('CONFIG_STUDIO_MANIFEST_REQUIRED',false),verifyOnBoot:bool('CONFIG_STUDIO_MANIFEST_VERIFY_ON_BOOT',false)}),
  limits:Object.freeze({definitions:int('CONFIG_STUDIO_MAX_DEFINITIONS',4096,1),issues:int('CONFIG_STUDIO_MAX_ISSUES',500,1),patchOperations:int('CONFIG_STUDIO_MAX_PATCH_OPERATIONS',1000,1),patchBytes:int('CONFIG_STUDIO_MAX_PATCH_BYTES',1048576,1),manifestBytes:int('CONFIG_STUDIO_MAX_MANIFEST_BYTES',16777216,1)}),
  mutations:Object.freeze({runtime:bool('CONFIG_STUDIO_RUNTIME_MUTATIONS',false),local:bool('CONFIG_STUDIO_LOCAL_MUTATIONS',false),distributed:bool('CONFIG_STUDIO_DISTRIBUTED_MUTATIONS',false),requireReason:bool('CONFIG_STUDIO_REQUIRE_REASON',true)}),
  studio:Object.freeze({host:process.env.CONFIG_STUDIO_HOST||'127.0.0.1',port:int('CONFIG_STUDIO_PORT',0,0,65535),requireToken:bool('CONFIG_STUDIO_REQUIRE_TOKEN',true),readOnly:bool('CONFIG_STUDIO_READ_ONLY',true)}),
});
