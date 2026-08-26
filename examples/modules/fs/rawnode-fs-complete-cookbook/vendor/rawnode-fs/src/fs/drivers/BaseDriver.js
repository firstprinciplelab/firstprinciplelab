'use strict';

import { notImplemented } from '../errors.js';
import {
  DRIVER_CAPABILITY_CONTRACT_VERSION,
  ReadonlyCapabilitySet,
  capabilitySnapshot,
  normalizeCapability,
  normalizeCapabilityDetails,
} from '../contracts/capabilities.js';

export class BaseDriver {
  constructor(options = {}) {
    this.options = options;
    this.name = options.name || this.constructor.name;
    this.readOnly = options.readOnly === true;
    this.capabilities = new ReadonlyCapabilitySet(options.capabilities || []);
    this.capabilityDetails = normalizeCapabilityDetails(
      this.capabilities,
      options.capabilityDetails || {},
      options.capabilityDefaults || {},
    );
    this.capabilityContractVersion = DRIVER_CAPABILITY_CONTRACT_VERSION;
    this._booted = false;
    this._closed = false;
  }

  async boot() { this._booted = true; this._closed = false; return this; }
  async close() { this._closed = true; this._booted = false; }
  supports(capability) { return this.capabilities.has(normalizeCapability(capability)); }
  describe() { return capabilitySnapshot(this); }
  async healthCheck() {
    return {
      ok: !this._closed,
      state: this._closed ? 'closed' : (this.readOnly ? 'read-only' : 'ready'),
      driver: this.name,
      readOnly: this.readOnly,
    };
  }

  async read() { throw notImplemented(`${this.name}.read is not implemented`); }
  async write() { throw notImplemented(`${this.name}.write is not implemented`); }
  async append() { throw notImplemented(`${this.name}.append is not implemented`); }
  async remove() { throw notImplemented(`${this.name}.remove is not implemented`); }
  async mkdir() { throw notImplemented(`${this.name}.mkdir is not implemented`); }
  async stat() { throw notImplemented(`${this.name}.stat is not implemented`); }
  async exists() { throw notImplemented(`${this.name}.exists is not implemented`); }
  async list() { throw notImplemented(`${this.name}.list is not implemented`); }
  async presign() { throw notImplemented(`${this.name}.presign is not implemented`); }
  async copy() { throw notImplemented(`${this.name}.copy is not implemented`); }
  async move() { throw notImplemented(`${this.name}.move is not implemented`); }
  async createMultipart() { throw notImplemented(`${this.name}.createMultipart is not implemented`); }
  async uploadPart() { throw notImplemented(`${this.name}.uploadPart is not implemented`); }
  async completeMultipart() { throw notImplemented(`${this.name}.completeMultipart is not implemented`); }
  async abortMultipart() { throw notImplemented(`${this.name}.abortMultipart is not implemented`); }
}

export default BaseDriver;
