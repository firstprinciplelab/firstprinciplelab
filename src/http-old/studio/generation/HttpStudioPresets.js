'use strict';
export const HTTP_STUDIO_PRESETS=Object.freeze([
  {id:'web',kind:'application',session:true,csrf:true,responseMode:'html'},
  {id:'api',kind:'application',session:false,csrf:false,responseMode:'json'},
  {id:'resource-api',kind:'feature',session:false,csrf:false,responseMode:'json',idempotency:true},
  {id:'admin',kind:'application',session:true,csrf:true,auth:true},
  {id:'internal-service',kind:'application',session:false,auth:true,sameOrigin:true},
  {id:'webhook',kind:'webhook',signature:true,idempotency:true},
  {id:'file-upload',kind:'upload',auth:true},
  {id:'private-download',kind:'download',auth:true},
  {id:'sse',kind:'sse',responseMode:'sse'},
  {id:'ndjson-stream',kind:'stream',responseMode:'ndjson'},
  {id:'report-export',kind:'download',responseMode:'file'},
  {id:'sdspa-page',kind:'endpoint',responseMode:'html'},
  {id:'live-hybrid',kind:'realtime-app',transport:'hybrid'},
  {id:'realtime-dashboard',kind:'realtime-app',transport:'sse'},
  {id:'serverless-api',kind:'application',target:'fetch'},
  {id:'edge-handler',kind:'application',target:'fetch'},
  {id:'health-and-metrics',kind:'feature',internal:true},
]);
export default HTTP_STUDIO_PRESETS;
