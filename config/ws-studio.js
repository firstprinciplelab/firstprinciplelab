'use strict';
const TRUE=new Set(['1','true','yes','y','on','enabled','enable']);const FALSE=new Set(['0','false','no','n','off','disabled','disable']);
function bool(name,fallback=false){const value=process.env[name];if(value==null||value==='')return fallback;const normalized=String(value).trim().toLowerCase();if(TRUE.has(normalized))return true;if(FALSE.has(normalized))return false;return fallback;}
function int(name,fallback,min=0,max=Number.MAX_SAFE_INTEGER){const value=Number(process.env[name]);return Number.isSafeInteger(value)&&value>=min&&value<=max?value:fallback;}
function csv(name,fallback=[]){const value=process.env[name];return value==null||value===''?[...fallback]:[...new Set(String(value).split(',').map((entry)=>entry.trim()).filter(Boolean))];}
const production=['production','prod'].includes(String(process.env.APP_ENV||process.env.NODE_ENV||'').toLowerCase());
export default Object.freeze({
 enabled:bool('WS_STUDIO_ENABLED',true),profile:process.env.WS_STUDIO_PROFILE||(production?'production':'enterprise'),strict:bool('WS_STUDIO_STRICT',true),failFast:bool('WS_STUDIO_FAIL_FAST',production),bootSummary:bool('WS_STUDIO_BOOT_SUMMARY',true),
 discovery:bool('WS_STUDIO_DISCOVERY',!production),discoveryPaths:csv('WS_STUDIO_DISCOVERY_PATHS',['app/Websocket','resources/websocket-studio/definitions','resources/websocket-studio/stories','resources/websocket-studio/scenarios']),sourceDirectories:csv('WS_STUDIO_SOURCE_DIRS',['app/Websocket','routes/ws','resources/assets/js/websocket','resources/websocket-studio']),registerCommands:bool('WS_STUDIO_REGISTER_COMMANDS',true),registerDefinitions:bool('WS_STUDIO_REGISTER_DEFINITIONS',false),
 manifest:Object.freeze({required:bool('WS_STUDIO_MANIFEST_REQUIRED',production),verifyOnBoot:bool('WS_STUDIO_MANIFEST_VERIFY_ON_BOOT',production),requireSignature:bool('WS_STUDIO_MANIFEST_REQUIRE_SIGNATURE',false),path:process.env.WS_STUDIO_MANIFEST_PATH||'storage/framework/ws-studio/manifests/ws-studio.json'}),
 limits:Object.freeze({definitions:int('WS_STUDIO_MAX_DEFINITIONS',10000,1),sourceBytes:int('WS_STUDIO_MAX_SOURCE_BYTES',8388608,1),manifestBytes:int('WS_STUDIO_MAX_MANIFEST_BYTES',16777216,1),graphNodes:int('WS_STUDIO_MAX_GRAPH_NODES',100000,1),graphEdges:int('WS_STUDIO_MAX_GRAPH_EDGES',500000,1),issues:int('WS_STUDIO_MAX_ISSUES',2000,1)}),
 watch:Object.freeze({enabled:false,debounceMs:int('WS_STUDIO_WATCH_DEBOUNCE_MS',100,10),persistent:bool('WS_STUDIO_WATCH_PERSISTENT',false)}),
 lifecycle:Object.freeze({allowTransportStart:false,allowTransportAutoStart:false,allowControlPlaneListener:false,backgroundStart:'explicit-only'}),
});
