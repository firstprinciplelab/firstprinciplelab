'use strict';

const CSI = '\x1B[';
const ANONYMOUS_OWNER = Symbol('rawnode-colors:cursor:anonymous');

export class CursorManager {
  constructor(writer) {
    this.writer = writer;
    this._hiddenOwners = new Map();
    this._hiddenRefs = 0;
    this._regions = new Map();
    this._seq = 0;
  }

  async hide(owner = ANONYMOUS_OWNER) {
    const first = this._hiddenRefs === 0;
    this._hiddenOwners.set(owner, (this._hiddenOwners.get(owner) || 0) + 1);
    this._hiddenRefs += 1;
    if (first) await this.writer.write(`${CSI}?25l`, { coalesceKey: 'cursor:visibility' });
  }

  async show(owner = ANONYMOUS_OWNER) {
    const count = this._hiddenOwners.get(owner) || 0;
    if (count <= 0) return false;

    if (count === 1) this._hiddenOwners.delete(owner);
    else this._hiddenOwners.set(owner, count - 1);
    this._hiddenRefs = Math.max(0, this._hiddenRefs - 1);

    if (this._hiddenRefs === 0) {
      await this.writer.write(`${CSI}?25h`, { coalesceKey: 'cursor:visibility' });
    }
    return true;
  }

  async acquireHidden(owner = Symbol('rawnode-colors:cursor-owner')) {
    let active = true;
    await this.hide(owner);
    return async () => {
      if (!active) return false;
      active = false;
      return this.show(owner);
    };
  }

  save() { return this.writer.write(`${CSI}s`); }
  restore() { return this.writer.write(`${CSI}u`); }
  clearLine() { return this.writer.write(`${CSI}2K\r`); }
  clearScreen() { return this.writer.write(`${CSI}2J${CSI}H`); }
  up(lines = 1) { return this.writer.write(`${CSI}${Math.max(1, lines | 0)}A`); }
  down(lines = 1) { return this.writer.write(`${CSI}${Math.max(1, lines | 0)}B`); }
  right(columns = 1) { return this.writer.write(`${CSI}${Math.max(1, columns | 0)}C`); }
  left(columns = 1) { return this.writer.write(`${CSI}${Math.max(1, columns | 0)}D`); }

  acquireRegion(lines = 1, owner = null) {
    const id = owner || `region-${++this._seq}`;
    if (this._regions.has(id)) return this._regions.get(id);
    const region = Object.freeze({
      id,
      lines: Math.max(1, Number(lines || 1)),
      release: () => this.releaseRegion(id),
    });
    this._regions.set(id, region);
    return region;
  }

  releaseRegion(id) {
    return this._regions.delete(id);
  }

  async restoreAll() {
    this._hiddenOwners.clear();
    this._hiddenRefs = 0;
    this._regions.clear();
    try { await this.writer.write(`${CSI}0m${CSI}?25h`); } catch {}
  }

  snapshot() {
    return {
      hidden: this._hiddenRefs > 0,
      hiddenRefs: this._hiddenRefs,
      hiddenOwners: Array.from(this._hiddenOwners.entries(), ([owner, refs]) => ({
        owner: typeof owner === 'symbol' ? owner.description || String(owner) : String(owner),
        refs,
      })),
      regions: Array.from(this._regions.values(), (region) => ({ id: region.id, lines: region.lines })),
    };
  }
}

export default CursorManager;
