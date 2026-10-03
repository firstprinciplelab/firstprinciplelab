'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class HttpClientApplicationDefinition extends HttpDefinition { static kind='client-application'; static target='fetch'; static baseUrl=''; static routes=Object.freeze([]); static middleware=Object.freeze([]); static describe(){const base=super.describe();return deepFreeze({...base,target:String(this.target||'fetch'),baseUrl:String(this.baseUrl||''),routes:Object.freeze([...(this.routes||[])]),middleware:uniqueStrings(this.middleware)});} }
export default HttpClientApplicationDefinition;
