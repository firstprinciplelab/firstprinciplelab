'use strict';
import { CssModuleContract } from './CssModuleContract.js';
import { deepFreeze, sha256 } from '../intelligence/support.js';
export class CssFederationManifest {
  constructor(input = {}) { this.schemaVersion = 1; this.application = String(input.application || input.id || ''); if (!this.application) throw new TypeError('CSS federation application is required.'); this.version = String(input.version || '1.0.0'); this.buildId = input.buildId || null; this.contracts = Object.freeze((input.contracts || []).map((contract) => contract instanceof CssModuleContract ? contract : new CssModuleContract(contract))); this.chunks = Object.freeze((input.chunks || []).map((chunk) => Object.freeze({ ...chunk }))); this.sharedTokens = Object.freeze({ ...(input.sharedTokens || {}) }); this.layers = Object.freeze([...(input.layers || [])].map(String)); this.capabilities = Object.freeze([...(input.capabilities || [])].map(String)); this.integrity = String(input.integrity || sha256(this.signable())); this.generatedAt = input.generatedAt || new Date().toISOString(); deepFreeze(this); }
  signable() { return { schemaVersion: this.schemaVersion, application: this.application, version: this.version, buildId: this.buildId, contracts: this.contracts, chunks: this.chunks, sharedTokens: this.sharedTokens, layers: this.layers, capabilities: this.capabilities }; }
  toJSON() { return { ...this.signable(), integrity: this.integrity, generatedAt: this.generatedAt }; }
}
export default CssFederationManifest;
