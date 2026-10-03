'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, parseBytes, uniqueStrings } from '../support/index.js';
export class HttpRequestDefinition extends HttpDefinition { static kind='request'; static contentTypes=Object.freeze(['application/json']); static maxBytes=1024*1024; static schema=null; static describe(){const base=super.describe();return deepFreeze({...base,contentTypes:uniqueStrings(this.contentTypes),maxBytes:parseBytes(this.maxBytes,1024*1024,{min:1}),schema:typeof this.schema==='function'?{type:'runtime',name:this.schema.name||'anonymous'}:this.schema});} static validate(value,context={}){return typeof this.schema==='function'?this.schema(value,context):value;} }
export default HttpRequestDefinition;
