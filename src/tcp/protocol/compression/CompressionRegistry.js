'use strict';
import { compress, decompress, COMPRESSION_ALGO } from '../../utils/Compression.js';

export class CompressionRegistry {
  constructor() {
    this.algorithms = new Map();
    this.register(COMPRESSION_ALGO.NONE, { compress: async (value) => value, decompress: async (value) => value });
    this.register(COMPRESSION_ALGO.DEFLATE, {
      compress: (value, options) => compress(COMPRESSION_ALGO.DEFLATE, value, options),
      decompress: (value, options) => decompress(COMPRESSION_ALGO.DEFLATE, value, options),
    });
  }
  register(name, implementation, options = {}) {
    if (!name || typeof implementation?.compress !== 'function' || typeof implementation?.decompress !== 'function') throw new TypeError('Compression implementation requires compress and decompress');
    if (this.algorithms.has(name) && options.replace !== true) throw new Error(`Compression algorithm already registered: ${name}`);
    this.algorithms.set(String(name), implementation); return this;
  }
  has(name) { return this.algorithms.has(String(name)); }
  names() { return Array.from(this.algorithms.keys()); }
  async compress(name, value, options) { const impl = this.algorithms.get(String(name)); if (!impl) throw new Error(`Unsupported compression: ${name}`); return impl.compress(value, options); }
  async decompress(name, value, options) { const impl = this.algorithms.get(String(name)); if (!impl) throw new Error(`Unsupported compression: ${name}`); return impl.decompress(value, options); }
}
export default CompressionRegistry;
