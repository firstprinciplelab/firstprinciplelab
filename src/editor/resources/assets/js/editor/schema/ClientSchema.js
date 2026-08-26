'use strict';

export class ClientSchema {
  constructor(options = {}) {
    this.blocks = new Map();
    this.marks = new Map();
    this.duplicate = options.duplicate || 'reject';
    this.compiled = false;
  }

  registerBlock(type, definition) {
    if (this.compiled) throw new Error('The client editor schema is compiled and cannot be mutated.');
    const name = String(type || '').trim();
    if (!name) throw new TypeError('Client block type is required.');
    if (this.blocks.has(name) && this.duplicate !== 'replace') {
      throw new Error(`Client editor block "${name}" is already registered.`);
    }
    if (!definition || typeof definition.create !== 'function' || typeof definition.update !== 'function') {
      throw new TypeError(`Client editor block "${name}" requires create() and update().`);
    }
    this.blocks.set(name, Object.freeze({ type: name, ...definition }));
    return this;
  }

  registerMark(name, definition = {}) {
    if (this.compiled) throw new Error('The client editor schema is compiled and cannot be mutated.');
    const key = String(name || '').trim();
    if (!key) throw new TypeError('Client mark name is required.');
    if (this.marks.has(key) && this.duplicate !== 'replace') {
      throw new Error(`Client editor mark "${key}" is already registered.`);
    }
    this.marks.set(key, Object.freeze({ name: key, ...definition }));
    return this;
  }

  hasBlock(type) {
    return this.blocks.has(String(type || ''));
  }

  block(type) {
    return this.blocks.get(String(type || '')) || this.blocks.get('unknown') || null;
  }

  mark(name) {
    return this.marks.get(String(name || '')) || null;
  }

  compile() {
    this.compiled = true;
    return this;
  }

  create(block, context) {
    const definition = this.block(block?.type);
    if (!definition) throw new Error(`No client renderer exists for editor block "${block?.type || ''}".`);
    return definition.create(block, context);
  }

  update(element, block, context) {
    const definition = this.block(block?.type);
    if (!definition) return;
    return definition.update(element, block, context);
  }

  command(type, name) {
    const definition = this.block(type);
    return definition?.commands?.[name] || null;
  }

  snapshot() {
    return {
      compiled: this.compiled,
      blocks: Array.from(this.blocks.keys()),
      marks: Array.from(this.marks.keys()),
    };
  }
}
