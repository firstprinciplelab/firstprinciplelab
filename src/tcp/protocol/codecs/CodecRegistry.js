'use strict';
import JsonCodec from './JsonCodec.js';
import BinaryCodec from './BinaryCodec.js';
import TextCodec from './TextCodec.js';

export class CodecRegistry {
  constructor(options = {}) {
    this.codecs = new Map();
    this.register(new JsonCodec(options.json));
    this.register(new BinaryCodec());
    this.register(new TextCodec(options.text));
    for (const codec of options.codecs || []) this.register(codec, { replace: true });
  }
  register(codec, options = {}) {
    if (!codec || typeof codec.name !== 'string' || typeof codec.encode !== 'function' || typeof codec.decode !== 'function') throw new TypeError('Codec must expose name, encode(), and decode()');
    if (this.codecs.has(codec.name) && options.replace !== true) throw new Error(`Codec already registered: ${codec.name}`);
    this.codecs.set(codec.name, codec); return this;
  }
  get(name) { const codec = this.codecs.get(String(name)); if (!codec) throw new Error(`Unknown codec: ${name}`); return codec; }
  has(name) { return this.codecs.has(String(name)); }
  names() { return Array.from(this.codecs.keys()); }
  encode(name, value) { return this.get(name).encode(value); }
  decode(name, buffer) { return this.get(name).decode(buffer); }
}
export default CodecRegistry;
