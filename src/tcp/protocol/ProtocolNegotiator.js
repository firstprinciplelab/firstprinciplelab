'use strict';

import { CAPABILITY, PROTOCOL_VERSION } from './constants.js';

export class ProtocolNegotiator {
  constructor(options = {}) {
    this.versions = Array.from(new Set(options.versions || [PROTOCOL_VERSION.V2, PROTOCOL_VERSION.V1])).sort((a, b) => b - a);
    this.preferredVersion = options.preferredVersion || this.versions[0];
    this.capabilities = new Set(options.capabilities || [CAPABILITY.TYPED_COMPRESSION, CAPABILITY.CANCELLATION, CAPABILITY.DEADLINES, CAPABILITY.HEARTBEAT]);
    this.codecs = Array.from(new Set(options.codecs || ['json', 'binary', 'text']));
    this.compression = Array.from(new Set(options.compression || ['none', 'deflate']));
  }

  hello(extra = {}) {
    return {
      t: 'hello',
      protocol: { name: 'rawnode-tcp', versions: this.versions, preferred: this.preferredVersion },
      capabilities: Array.from(this.capabilities),
      codecs: this.codecs,
      compression: this.compression,
      ...extra,
    };
  }

  negotiate(peer = {}) {
    const peerVersions = peer?.protocol?.versions || (peer.v ? [peer.v] : [PROTOCOL_VERSION.V2]);
    const version = this.versions.find((candidate) => peerVersions.includes(candidate)) || null;
    const peerCaps = new Set(peer.capabilities || []);
    const capabilities = Array.from(this.capabilities).filter((name) => peerCaps.has(name));
    const codec = this.codecs.find((name) => (peer.codecs || ['json']).includes(name)) || 'json';
    const compression = this.compression.find((name) => (peer.compression || ['none']).includes(name)) || 'none';
    return { version, capabilities, codec, compression, typedCompression: capabilities.includes(CAPABILITY.TYPED_COMPRESSION) };
  }
}
export default ProtocolNegotiator;
