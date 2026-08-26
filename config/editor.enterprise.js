const env=(key,fallback)=>process.env[key]??fallback;
const bool=(value,fallback=true)=>value==null?fallback:!['0','false','off','no'].includes(String(value).toLowerCase());
const number=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
export default Object.freeze({
 protocol:3,
 studio:{enabled:bool(env('EDITOR_STUDIO_ENABLED'),true),path:env('EDITOR_STUDIO_PATH','/editor/:documentId'),view:env('EDITOR_STUDIO_VIEW','editor.studio'),middleware:['web','auth']},
 realtime:{enabled:bool(env('EDITOR_REALTIME_ENABLED'),true),namespace:env('EDITOR_REALTIME_NAMESPACE','/editor'),ackTimeout:number(env('EDITOR_ACK_TIMEOUT'),10_000),maxPending:number(env('EDITOR_MAX_PENDING'),256)},
 collaboration:{presenceTtl:number(env('EDITOR_PRESENCE_TTL'),45_000),comments:bool(env('EDITOR_COMMENTS_ENABLED'),true)},
 workflow:{enabled:bool(env('EDITOR_WORKFLOW_ENABLED'),true),initialState:'draft'},
 documents:{maxBytes:number(env('EDITOR_MAX_DOCUMENT_BYTES'),5_000_000),maxBlocks:number(env('EDITOR_MAX_BLOCKS'),100_000),maxDepth:number(env('EDITOR_MAX_DEPTH'),64)},
 autosave:number(env('EDITOR_AUTOSAVE_MS'),1_500),
 security:{allowRawHtml:false,allowDataImages:false,allowedUrlProtocols:['http:','https:','mailto:','tel:']},
 observability:{metrics:bool(env('EDITOR_METRICS_ENABLED'),true),events:bool(env('EDITOR_EVENTS_ENABLED'),true)},
 compatibility:{nativeWebSocket:false,readProtocolVersions:[1,2,3]},
});
