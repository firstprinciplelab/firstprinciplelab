'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class WebSocketStoryDefinition extends WebSocketDefinition { static kind='story'; static subject=null; static payload=Object.freeze({}); static expected=Object.freeze({});
static describe(){ if(!this.subject)throw new TypeError('WebSocket story requires a subject.'); return deepFreeze({ ...super.describe(),subject:String(this.subject),payload:projectDiagnostic(this.payload||{}),expected:projectDiagnostic(this.expected||{}) }); }}
export default WebSocketStoryDefinition;
