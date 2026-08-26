'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class TcpDurabilityDefinition extends TcpDefinition {
  static kind = 'durability';
  static stream = null;
  static deadLetterStream = null;
  static group = 'rawnode-tcp';
  static maxLength = 100_000;
  static batchSize = 100;
  static blockMs = 5_000;
  static maxAttempts = 5;
  static required = false;
  static describe(){const stream=String(this.stream||'').trim();if(!stream)throw new TypeError('TCP durability stream is required.');return deepFreeze({ ...super.describe(), stream, deadLetterStream:String(this.deadLetterStream||`${stream}:dead`), group:String(this.group||'rawnode-tcp'), maxLength:Math.max(100,Number(this.maxLength)||100000), batchSize:Math.max(1,Number(this.batchSize)||100), blockMs:Math.max(0,Number(this.blockMs)||5000), maxAttempts:Math.max(1,Number(this.maxAttempts)||5), required:this.required===true });}
}
export default TcpDurabilityDefinition;
