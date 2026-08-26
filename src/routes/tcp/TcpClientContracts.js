'use strict';

import ServerClientContractRegistry from '../client/server/ServerClientContractRegistry.js';

const registry = new ServerClientContractRegistry('tcp');

export function getTcpClientContractRegistry() { return registry; }
export function tcpOutbound(event, options = {}) { return registry.outbound(event, options); }
export function resetTcpClientContracts() { registry.reset(); }

export function installTcpClientContractExtensions(facade) {
  if (!facade || (typeof facade !== 'function' && typeof facade !== 'object')) return facade;
  if (typeof facade.outbound !== 'function') {
    Object.defineProperty(facade, 'outbound', {
      configurable: true,
      value(event, options = {}) { return tcpOutbound(event, options); },
    });
  }
  return facade;
}

export default registry;
