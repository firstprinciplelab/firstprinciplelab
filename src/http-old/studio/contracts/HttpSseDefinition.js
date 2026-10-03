'use strict';
import HttpStreamDefinition from './HttpStreamDefinition.js';
export class HttpSseDefinition extends HttpStreamDefinition { static kind='sse'; static endpointKind='sse'; static response=Object.freeze({status:200,mode:'sse',contentTypes:Object.freeze(['text/event-stream']),maxBytes:0}); static heartbeatMs=15000; static retryMs=3000; }
export default HttpSseDefinition;
