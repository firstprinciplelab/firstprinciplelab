'use strict';
import HttpEndpointDefinition from './HttpEndpointDefinition.js';
export class HttpUploadDefinition extends HttpEndpointDefinition { static kind='upload'; static endpointKind='upload'; static method='POST'; static request=Object.freeze({contentTypes:Object.freeze(['multipart/form-data']),maxBytes:16*1024*1024,schema:null}); static maxFiles=10; static maxFields=100; }
export default HttpUploadDefinition;
