'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class HttpSecurityDefinition extends HttpDefinition { static kind='security'; static sameOrigin=false; static csrf=false; static cors=null; static trustedProxies=Object.freeze([]); static allowedHosts=Object.freeze([]); static describe(){const base=super.describe();return deepFreeze({...base,sameOrigin:this.sameOrigin===true,csrf:this.csrf===true,cors:this.cors||null,trustedProxies:uniqueStrings(this.trustedProxies),allowedHosts:uniqueStrings(this.allowedHosts)});} }
export default HttpSecurityDefinition;
