'use strict';
import HttpEndpointDefinition from './HttpEndpointDefinition.js';
export class HttpDownloadDefinition extends HttpEndpointDefinition { static kind='download'; static endpointKind='download'; static method='GET'; static response=Object.freeze({status:200,mode:'file',contentTypes:Object.freeze(['application/octet-stream']),maxBytes:0}); static ranges=true; static disposition='attachment'; }
export default HttpDownloadDefinition;
