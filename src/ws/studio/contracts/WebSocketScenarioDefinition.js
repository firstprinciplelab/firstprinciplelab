'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class WebSocketScenarioDefinition extends WebSocketDefinition { static kind='scenario'; static steps=Object.freeze([]); static expected=Object.freeze({});
static describe(){ return deepFreeze({ ...super.describe(),steps:projectDiagnostic(this.steps||[]),expected:projectDiagnostic(this.expected||{}) }); }}
export default WebSocketScenarioDefinition;
