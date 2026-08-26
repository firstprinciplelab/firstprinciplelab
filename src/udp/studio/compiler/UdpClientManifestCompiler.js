'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
import UdpClientRouteGraphCompiler from './UdpClientRouteGraphCompiler.js';
export class UdpClientManifestCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.clientGraph = options.clientGraph || new UdpClientRouteGraphCompiler(options);
    this.protocolVersion = String(options.protocolVersion || '2.0.0');
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 16 * 1024 * 1024);
  }
  compile(options = {}) {
    const graph = this.clientGraph.compile(options);
    const base = {
      schemaVersion: 2,
      protocol: 'udp',
      protocolVersion: this.protocolVersion,
      features: Object.freeze([
        'datagrams',
        'reliable-delivery',
        'correlated-queries',
        'idempotency',
        'replay-policy',
        'validated-peers',
        'aead',
        'fragmentation',
        'reassembly',
        'client-controllers',
        'client-middleware',
        'manifest-fingerprint',
      ]),
      routes: graph.routes.map(({ source, ...entry }) => Object.freeze(entry)),
    };
    const serialized = stableStringify(base);
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxBytes) {
      throw new RangeError(`UDP client manifest exceeds ${this.maxBytes} bytes.`);
    }
    return deepFreeze({ ...base, fingerprint: sha256(serialized), bytes });
  }
  render(manifest = this.compile(), format = 'json') {
    if (format === 'esm') {
      return `'use strict';\n\nexport default Object.freeze(${JSON.stringify(manifest, null, 2)});\n`;
    }
    return `${JSON.stringify(manifest, null, 2)}\n`;
  }
  renderEsm(manifest = this.compile()) { return this.render(manifest, 'esm'); }
}
export default UdpClientManifestCompiler;
