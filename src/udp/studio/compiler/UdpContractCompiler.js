'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
const OPERATION_KINDS = new Set(['datagram','command','query','event','broadcast']);
export class UdpContractCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 16 * 1024 * 1024);
  }
  compile() {
    const definitions = this.registry.all().map(({ implementation, sourceFile, ...entry }) => ({
      ...entry,
      sourceFile: sourceFile || null,
    }));
    const operations = definitions.filter((entry) => OPERATION_KINDS.has(entry.kind));
    const document = {
      schemaVersion: 2,
      protocol: 'udp',
      definitions,
      operations,
      applications: definitions.filter((entry) => entry.kind === 'application'),
      clients: definitions.filter((entry) => entry.kind === 'client-application'),
      peerGroups: definitions.filter((entry) => entry.kind === 'peer-group'),
      reliabilityPolicies: definitions.filter((entry) => entry.kind === 'reliability'),
      handshakes: definitions.filter((entry) => entry.kind === 'handshake'),
      encryptionPolicies: definitions.filter((entry) => entry.kind === 'encryption'),
      compressionPolicies: definitions.filter((entry) => entry.kind === 'compression'),
    };
    const serialized = stableStringify(document);
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxBytes) {
      throw new RangeError(`UDP contract document exceeds ${this.maxBytes} bytes.`);
    }
    return deepFreeze({ ...document, fingerprint: sha256(serialized), bytes });
  }
}
export default UdpContractCompiler;
