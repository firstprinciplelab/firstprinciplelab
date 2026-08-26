'use strict';
import HttpEndpointDefinition from './HttpEndpointDefinition.js';
export class HttpStreamDefinition extends HttpEndpointDefinition { static kind='stream'; static endpointKind='stream'; static method='GET'; static response=Object.freeze({status:200,mode:'stream',contentTypes:Object.freeze(['application/octet-stream']),maxBytes:0}); static heartbeatMs=0; }
export default HttpStreamDefinition;
