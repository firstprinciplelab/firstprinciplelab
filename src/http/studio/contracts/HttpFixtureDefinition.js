'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class HttpFixtureDefinition extends HttpDefinition { static kind='fixture'; static value=Object.freeze({}); static describe(){const base=super.describe();return deepFreeze({...base,value:this.value});} }
export default HttpFixtureDefinition;
