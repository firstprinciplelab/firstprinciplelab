'use strict';
import { dataForget, dataGet, dataHas, dataSet, parseDataPath } from '../primitives/object.js';
export class DataPath {
  constructor(target, path = []) { this.target = target; this.parts = parseDataPath(path); Object.freeze(this.parts); Object.freeze(this); }
  child(path) { return new DataPath(this.target, [...this.parts, ...parseDataPath(path)]); }
  get(fallback = undefined, options = {}) { return dataGet(this.target, this.parts, fallback, options); }
  has(options = {}) { return dataHas(this.target, this.parts, options); }
  set(value, options = {}) { return dataSet(this.target, this.parts, value, options); }
  forget(options = {}) { return dataForget(this.target, this.parts, options); }
  toString() { return this.parts.join('.'); }
}
export function dataPath(target, path = []) { return new DataPath(target, path); }
export default DataPath;
export const pathValue = dataPath;
