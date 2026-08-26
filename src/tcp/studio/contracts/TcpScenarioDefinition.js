'use strict';
import TcpStoryDefinition from './TcpStoryDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class TcpScenarioDefinition extends TcpStoryDefinition {
  static kind = 'scenario';
  static simulation = 'rpc';
  static steps = Object.freeze([]);
  static describe(){return deepFreeze({ ...super.describe(), kind:'scenario', simulation:String(this.simulation||'rpc'), steps:projectDiagnostic(this.steps||[]) });}
}
export default TcpScenarioDefinition;
