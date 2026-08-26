'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpMessageStreamDefinition extends UdpDefinition {
  static kind = 'message-stream';
  static path = null;
  static reliability = 'reliable';
  static codec = 'buffer';
  static chunkBytes = 1_024;
  static maximumMessageBytes = 256 * 1024;
  static maximumConcurrentMessages = 128;
  static reassemblyTimeoutMs = 5_000;
  static checksum = 'sha256';
  static resumable = false;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      path: String(this.path || this.id),
      reliability: String(this.reliability || 'reliable'),
      codec: String(this.codec || 'buffer'),
      chunkBytes: Math.max(256, Number(this.chunkBytes) || 1_024),
      maximumMessageBytes: Math.max(1_024, Number(this.maximumMessageBytes) || 256 * 1024),
      maximumConcurrentMessages: Math.max(1, Number(this.maximumConcurrentMessages) || 128),
      reassemblyTimeoutMs: Math.max(100, Number(this.reassemblyTimeoutMs) || 5_000),
      checksum: String(this.checksum || 'sha256'),
      resumable: this.resumable === true,
    });
  }
}
export default UdpMessageStreamDefinition;
