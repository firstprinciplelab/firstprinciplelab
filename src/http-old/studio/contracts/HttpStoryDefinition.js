'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class HttpStoryDefinition extends HttpDefinition { static kind='story'; static endpoint=null; static request=Object.freeze({}); static expected=Object.freeze({}); static describe(){const base=super.describe();return deepFreeze({...base,endpoint:this.endpoint?.id||this.endpoint||null,request:{...(this.request||{})},expected:{...(this.expected||{})}});} }
export default HttpStoryDefinition;
