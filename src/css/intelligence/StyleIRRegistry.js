'use strict';

import { StyleIR } from './StyleIR.js';
import { deepFreeze, sha256 } from './support.js';

export class StyleIRRegistry {
  constructor(options = {}) {
    this.maxSheets = Math.max(1, Number(options.maxSheets || 10_000));
    this.maxNodes = Math.max(1, Number(options.maxNodes || 1_000_000));
    this.sheets = new Map();
    this.nodeIndex = new Map();
    this.tokenDependents = new Map();
    this.ownerSheets = new Map();
    this.metrics = options.metrics || null;
  }

  register(input, options = {}) {
    const ir = input instanceof StyleIR ? input : StyleIR.fromSource(input.cssText || input.source || '', input);
    const previous = this.sheets.get(ir.sheetId);
    if (!previous && this.sheets.size >= this.maxSheets) throw Object.assign(new RangeError('Style IR sheet limit exceeded.'), { code: 'CSS_STYLE_IR_SHEET_LIMIT' });
    const projected = this.nodeIndex.size - (previous?.nodes.size || 0) + ir.nodes.size;
    if (projected > this.maxNodes) throw Object.assign(new RangeError('Style IR node limit exceeded.'), { code: 'CSS_STYLE_IR_NODE_LIMIT', details: { projected, maximum: this.maxNodes } });
    if (previous) this._deindex(previous);
    this.sheets.set(ir.sheetId, ir);
    this._index(ir);
    this.metrics?.gauge?.('style_ir_sheets', this.sheets.size);
    this.metrics?.gauge?.('style_ir_nodes', this.nodeIndex.size);
    return Object.freeze({ ir, previous, replaced: Boolean(previous), reason: options.reason || null });
  }

  _index(ir) {
    for (const node of ir.nodes.values()) {
      this.nodeIndex.set(node.id, node);
      for (const reference of node.dependencies || []) {
        const dependents = this.tokenDependents.get(reference) || new Set();
        dependents.add(node.id);
        this.tokenDependents.set(reference, dependents);
      }
    }
    if (ir.owner) {
      const sheets = this.ownerSheets.get(ir.owner) || new Set();
      sheets.add(ir.sheetId);
      this.ownerSheets.set(ir.owner, sheets);
    }
  }

  _deindex(ir) {
    for (const node of ir.nodes.values()) {
      this.nodeIndex.delete(node.id);
      for (const reference of node.dependencies || []) {
        const dependents = this.tokenDependents.get(reference);
        dependents?.delete(node.id);
        if (dependents?.size === 0) this.tokenDependents.delete(reference);
      }
    }
    if (ir.owner) {
      const sheets = this.ownerSheets.get(ir.owner);
      sheets?.delete(ir.sheetId);
      if (sheets?.size === 0) this.ownerSheets.delete(ir.owner);
    }
  }

  remove(sheetId) {
    const key = String(sheetId);
    const ir = this.sheets.get(key);
    if (!ir) return false;
    this._deindex(ir);
    this.sheets.delete(key);
    return true;
  }

  get(sheetId) { return this.sheets.get(String(sheetId)) || null; }
  node(id) { return this.nodeIndex.get(String(id)) || null; }
  all() { return Object.freeze([...this.sheets.values()]); }
  byOwner(owner) { return Object.freeze([...(this.ownerSheets.get(String(owner)) || [])].map((id) => this.sheets.get(id)).filter(Boolean)); }
  dependingOn(reference) { return Object.freeze([...(this.tokenDependents.get(String(reference)) || [])].map((id) => this.nodeIndex.get(id)).filter(Boolean)); }
  revision() { return sha256([...this.sheets.values()].map((ir) => ({ sheetId: ir.sheetId, revision: ir.revision?.hash || ir.digest() })).sort((a, b) => a.sheetId.localeCompare(b.sheetId))); }
  snapshot() { return deepFreeze({ counts: { sheets: this.sheets.size, nodes: this.nodeIndex.size, tokenReferences: this.tokenDependents.size, owners: this.ownerSheets.size }, revision: this.revision(), sheets: [...this.sheets.values()].map((ir) => ir.snapshot()) }); }
  clear() { this.sheets.clear(); this.nodeIndex.clear(); this.tokenDependents.clear(); this.ownerSheets.clear(); }
}

export default StyleIRRegistry;
