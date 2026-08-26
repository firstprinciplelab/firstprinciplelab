'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpPresenceDefinition extends UdpDefinition {
  static kind = 'presence';
  static prefix = 'rawnode:udp:presence:';
  static identity = 'authenticated-subject';
  static heartbeatMs = 10_000;
  static ttlMs = 30_000;
  static cleanupIntervalMs = 30_000;
  static maximumMetadataBytes = 4_096;
  static distributed = false;
  static describe() {
    const heartbeatMs = Math.max(250, Number(this.heartbeatMs) || 10_000);
    const ttlMs = Math.max(heartbeatMs * 2, Number(this.ttlMs) || 30_000);
    return deepFreeze({
      ...super.describe(),
      prefix: String(this.prefix || 'rawnode:udp:presence:'),
      identity: String(this.identity || 'authenticated-subject'),
      heartbeatMs,
      ttlMs,
      cleanupIntervalMs: Math.max(1_000, Number(this.cleanupIntervalMs) || 30_000),
      maximumMetadataBytes: Math.max(128, Number(this.maximumMetadataBytes) || 4_096),
      distributed: this.distributed === true,
    });
  }
}
export default UdpPresenceDefinition;
