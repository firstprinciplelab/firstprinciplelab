'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpReliabilityDefinition extends UdpDefinition {
  static kind = 'reliability';
  static mode = 'reliable';
  static maxChunkSize = 1_024;
  static maxMessageSize = 256 * 1024;
  static maxPending = 256;
  static maxQueue = 2_048;
  static maxRetries = 8;
  static initialRtoMs = 200;
  static minRtoMs = 60;
  static maxRtoMs = 2_000;
  static ackDelayMs = 15;
  static reorderWindow = 64;
  static describe() {
    const minRtoMs = Math.max(1, Number(this.minRtoMs) || 60);
    const maxRtoMs = Math.max(minRtoMs, Number(this.maxRtoMs) || 2_000);
    return deepFreeze({
      ...super.describe(),
      mode: String(this.mode || 'reliable'),
      maxChunkSize: Math.max(256, Number(this.maxChunkSize) || 1_024),
      maxMessageSize: Math.max(1_024, Number(this.maxMessageSize) || 256 * 1024),
      maxPending: Math.max(1, Number(this.maxPending) || 256),
      maxQueue: Math.max(1, Number(this.maxQueue) || 2_048),
      maxRetries: Math.max(0, Number(this.maxRetries) || 8),
      initialRtoMs: Math.min(maxRtoMs, Math.max(minRtoMs, Number(this.initialRtoMs) || 200)),
      minRtoMs,
      maxRtoMs,
      ackDelayMs: Math.max(0, Number(this.ackDelayMs) || 15),
      reorderWindow: Math.max(1, Number(this.reorderWindow) || 64),
    });
  }
}
export default UdpReliabilityDefinition;
