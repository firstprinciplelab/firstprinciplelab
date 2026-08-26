'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class TcpStoryDefinition extends TcpDefinition {
  static kind = 'story';
  static subject = null;
  static state = Object.freeze({});
  static expected = Object.freeze({});
  static describe(){return deepFreeze({ ...super.describe(), subject:String(this.subject||''), state:projectDiagnostic(this.state||{}), expected:projectDiagnostic(this.expected||{}) });}
}
export default TcpStoryDefinition;
