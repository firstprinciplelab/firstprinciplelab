'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class HttpScenarioDefinition extends HttpDefinition { static kind='scenario'; static simulation='request'; static state=Object.freeze({}); static expected=Object.freeze({}); static describe(){const base=super.describe();return deepFreeze({...base,simulation:String(this.simulation||'request'),state:{...(this.state||{})},expected:{...(this.expected||{})}});} }
export default HttpScenarioDefinition;
