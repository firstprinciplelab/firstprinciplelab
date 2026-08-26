'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class WebSocketContractDefinition extends WebSocketDefinition { static kind='contract'; static input=Object.freeze({}); static output=Object.freeze({}); static errors=Object.freeze({});
static describe(){ return deepFreeze({ ...super.describe(),input:projectDiagnostic(this.input||{}),output:projectDiagnostic(this.output||{}),errors:projectDiagnostic(this.errors||{}) }); }}
export default WebSocketContractDefinition;
