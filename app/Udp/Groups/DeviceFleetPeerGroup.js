'use strict';

import { UdpPeerGroupDefinition } from '#udp/studio/index.js';

export default class DeviceFleetPeerGroup extends UdpPeerGroupDefinition {
  static id = 'device.fleet';
  static prefix = 'device:fleet:';
  static scope = 'tenant';
  static maxGroups = 10_000;
  static maxPeersPerGroup = 10_000;
  static membershipTtlMs = 60_000;
  static authenticatedSubjectRequired = true;
  static distributed = false;
}
