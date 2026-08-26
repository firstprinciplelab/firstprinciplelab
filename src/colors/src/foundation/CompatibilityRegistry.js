'use strict';

function keyName(key) {
  return typeof key === 'symbol' ? `@@${key.description || ''}` : String(key);
}

export class CompatibilityRegistry {
  constructor(options = {}) {
    this.version = options.version || 'v1';
    this.baseline = options.baseline || null;
  }

  capture(target) {
    return Reflect.ownKeys(target).map((key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      let valueType = 'unknown';
      let error = null;
      try { valueType = typeof Reflect.get(target, key); }
      catch (caught) { valueType = 'throws'; error = { name: caught.name, message: caught.message }; }
      return {
        key: keyName(key),
        symbol: typeof key === 'symbol',
        valueType,
        error,
        descriptor: descriptor ? {
          enumerable: !!descriptor.enumerable,
          configurable: !!descriptor.configurable,
          writable: Object.prototype.hasOwnProperty.call(descriptor, 'writable') ? !!descriptor.writable : null,
          getter: typeof descriptor.get === 'function',
          setter: typeof descriptor.set === 'function',
        } : null,
      };
    });
  }

  compare(target, baseline = this.baseline) {
    if (!baseline) return { ok: true, missing: [], changed: [], added: [] };
    const current = new Map(this.capture(target).map((entry) => [entry.key, entry]));
    const expected = new Map((baseline.manifest || baseline).map((entry) => [entry.key, entry]));
    const missing = [];
    const changed = [];
    const added = [];
    for (const [key, entry] of expected) {
      const actual = current.get(key);
      if (!actual) { missing.push(key); continue; }
      if (entry.valueType !== actual.valueType && entry.valueType !== 'throws') changed.push({ key, expected: entry.valueType, actual: actual.valueType });
    }
    for (const key of current.keys()) if (!expected.has(key)) added.push(key);
    return { ok: missing.length === 0 && changed.length === 0, missing, changed, added };
  }

  attachMissing(target, source) {
    if (!source) return target;
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.hasOwnProperty.call(target, key)) continue;
      const descriptor = Reflect.getOwnPropertyDescriptor(source, key);
      try { Reflect.defineProperty(target, key, descriptor); } catch {}
    }
    return target;
  }
}

export default CompatibilityRegistry;
