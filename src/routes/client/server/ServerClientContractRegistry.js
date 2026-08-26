'use strict';

import ServerClientContract from './ServerClientContract.js';
import { normalizeProtocol } from '../core/safe.js';

export class ServerClientContractRegistry {
  constructor(protocol) {
    this.protocol = normalizeProtocol(protocol);
    this.contracts = [];
    this.byName = new Map();
  }

  outbound(value, options = {}) {
    const key = this.protocol === 'udp' ? 'path' : 'event';
    const contract = new ServerClientContract(this, { ...options, [key]: value });
    this.contracts.push(contract);
    this.reindex(contract);
    return contract;
  }

  reindex(contract) {
    for (const [name, value] of this.byName) if (value === contract) this.byName.delete(name);
    this.byName.set(contract.nameOrSignature, contract);
  }

  list() { return Object.freeze(this.contracts.map((contract) => contract.toManifest())); }
  reset() { this.contracts.length = 0; this.byName.clear(); }
}

export default ServerClientContractRegistry;
