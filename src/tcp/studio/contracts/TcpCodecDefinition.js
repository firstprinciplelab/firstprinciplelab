'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class TcpCodecDefinition extends TcpDefinition {
  static kind = 'codec';
  static mediaType = 'application/octet-stream';
  static deterministic = true;
  static maximumBytes = 8 * 1024 * 1024;
  static encode(value){return value;}
  static decode(value){return value;}
  static describe(){return deepFreeze({ ...super.describe(), mediaType:String(this.mediaType||'application/octet-stream'), deterministic:this.deterministic!==false, maximumBytes:Math.max(1,Number(this.maximumBytes)||8388608), encoder:this.encode?.name||'encode', decoder:this.decode?.name||'decode' });}
}
export default TcpCodecDefinition;
