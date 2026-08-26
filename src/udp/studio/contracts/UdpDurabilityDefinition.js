'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpDurabilityDefinition extends UdpDefinition {
  static kind = 'durability';
  static stream = null;
  static deadLetterStream = null;
  static group = 'rawnode-udp';
  static consumer = null;
  static maxLength = 100_000;
  static batchSize = 100;
  static blockMs = 5_000;
  static maxAttempts = 5;
  static claimIdleMs = 30_000;
  static describe() {
    const stream = String(this.stream || `rawnode:udp:${this.id || 'operations'}`);
    return deepFreeze({
      ...super.describe(),
      stream,
      deadLetterStream: String(this.deadLetterStream || `${stream}:dead`),
      group: String(this.group || 'rawnode-udp'),
      consumer: this.consumer == null ? null : String(this.consumer),
      maxLength: Math.max(100, Number(this.maxLength) || 100_000),
      batchSize: Math.max(1, Number(this.batchSize) || 100),
      blockMs: Math.max(0, Number(this.blockMs) || 5_000),
      maxAttempts: Math.max(1, Number(this.maxAttempts) || 5),
      claimIdleMs: Math.max(1_000, Number(this.claimIdleMs) || 30_000),
    });
  }
}
export default UdpDurabilityDefinition;
