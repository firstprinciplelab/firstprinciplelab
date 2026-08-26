'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpCompressionDefinition extends UdpDefinition {
  static kind = 'compression';
  static enabled = false;
  static algorithm = 'deflateRaw';
  static level = 1;
  static minimumBytes = 1_024;
  static maximumSyncBytes = 32 * 1024;
  static minimumSavings = 32;
  static maximumInflateBytes = 64 * 1024;
  static requireEncryption = true;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      enabled: this.enabled === true,
      algorithm: String(this.algorithm || 'deflateRaw'),
      level: Math.max(0, Math.min(11, Number(this.level) || 1)),
      minimumBytes: Math.max(1, Number(this.minimumBytes) || 1_024),
      maximumSyncBytes: Math.max(1, Number(this.maximumSyncBytes) || 32 * 1024),
      minimumSavings: Math.max(0, Number(this.minimumSavings) || 32),
      maximumInflateBytes: Math.max(1, Number(this.maximumInflateBytes) || 64 * 1024),
      requireEncryption: this.requireEncryption !== false,
    });
  }
}
export default UdpCompressionDefinition;
