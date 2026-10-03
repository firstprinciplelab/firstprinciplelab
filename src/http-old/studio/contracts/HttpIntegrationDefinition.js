'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class HttpIntegrationDefinition extends HttpDefinition { static kind='integration'; static requires=Object.freeze([]); static optional=Object.freeze([]); static describe(){const base=super.describe();return deepFreeze({...base,requires:uniqueStrings(this.requires),optional:uniqueStrings(this.optional)});} }
export default HttpIntegrationDefinition;
