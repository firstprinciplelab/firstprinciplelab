'use strict';

import ServerClientContractRegistry from '../client/server/ServerClientContractRegistry.js';

const registry = new ServerClientContractRegistry('udp');

export function getUdpClientContractRegistry() { return registry; }
export function udpOutbound(path, options = {}) { return registry.outbound(path, { kind: 'datagram', ...options }); }
export function resetUdpClientContracts() { registry.reset(); }

export function installUdpClientContractExtensions(facade) {
  if (!facade || (typeof facade !== 'function' && typeof facade !== 'object')) return facade;
  if (typeof facade.outbound !== 'function') {
    Object.defineProperty(facade, 'outbound', {
      configurable: true,
      value(path, options = {}) { return udpOutbound(path, options); },
    });
  }
  return facade;
}

export default registry;
