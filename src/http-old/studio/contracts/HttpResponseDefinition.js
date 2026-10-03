'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, parseBytes, uniqueStrings } from '../support/index.js';
export class HttpResponseDefinition extends HttpDefinition { static kind='response'; static status=200; static mode='json'; static contentTypes=Object.freeze(['application/json']); static maxBytes=8*1024*1024; static schema=null; static describe(){const base=super.describe();return deepFreeze({...base,status:Math.max(100,Math.min(599,Number(this.status)||200)),mode:String(this.mode||'json'),contentTypes:uniqueStrings(this.contentTypes),maxBytes:parseBytes(this.maxBytes,8*1024*1024,{min:0}),schema:typeof this.schema==='function'?{type:'runtime',name:this.schema.name||'anonymous'}:this.schema});} }
export default HttpResponseDefinition;
