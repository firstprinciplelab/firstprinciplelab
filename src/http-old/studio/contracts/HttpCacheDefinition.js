'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, parseDuration, uniqueStrings } from '../support/index.js';
export class HttpCacheDefinition extends HttpDefinition { static kind='cache'; static enabled=true; static private=false; static ttlMs=60000; static vary=Object.freeze([]); static tags=Object.freeze([]); static describe(){const base=super.describe();return deepFreeze({...base,enabled:this.enabled!==false,private:this.private===true,ttlMs:parseDuration(this.ttlMs,60000,{min:0}),vary:uniqueStrings(this.vary),cacheTags:uniqueStrings(this.tags)});} }
export default HttpCacheDefinition;
