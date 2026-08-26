'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpPeerGroupDefinition extends UdpDefinition {
  static kind = 'peer-group';
  static prefix = 'udp:group:';
  static scope = 'local';
  static maxGroups = 10_000;
  static maxPeersPerGroup = 10_000;
  static membershipTtlMs = 60_000;
  static authenticatedSubjectRequired = true;
  static distributed = false;
  static redisPrefix = null;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      prefix: String(this.prefix || 'udp:group:'),
      scope: String(this.scope || 'local'),
      maxGroups: Math.max(1, Number(this.maxGroups) || 10_000),
      maxPeersPerGroup: Math.max(1, Number(this.maxPeersPerGroup) || 10_000),
      membershipTtlMs: Math.max(1_000, Number(this.membershipTtlMs) || 60_000),
      authenticatedSubjectRequired: this.authenticatedSubjectRequired !== false,
      distributed: this.distributed === true,
      redisPrefix: this.redisPrefix == null ? null : String(this.redisPrefix),
    });
  }
}
export default UdpPeerGroupDefinition;
