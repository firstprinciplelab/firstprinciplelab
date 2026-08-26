'use strict';

const Module = require('node:module');

class CjsModuleInterceptor {
  constructor() {
    this.mocks = new Map();
    this.originalLoad = null;
    this.installed = false;
  }

  install() {
    if (this.installed) return this;
    this.installed = true;
    this.originalLoad = Module._load;
    const self = this;
    Module._load = function rawNodeTestLoad(request, parent, isMain) {
      const record = self.mocks.get(request);
      if (record) {
        if (!record.initialized) {
          record.value = typeof record.factory === 'function' ? record.factory({ request, parent }) : record.factory;
          record.initialized = true;
        }
        return record.value;
      }
      return self.originalLoad.call(this, request, parent, isMain);
    };
    return this;
  }

  mock(request, factory) {
    this.install();
    this.mocks.set(String(request), { factory, initialized: false, value: undefined });
    return () => this.unmock(request);
  }

  unmock(request) { return this.mocks.delete(String(request)); }

  restore() {
    if (!this.installed) return false;
    if (Module._load !== this.originalLoad) Module._load = this.originalLoad;
    this.mocks.clear();
    this.installed = false;
    return true;
  }
}

module.exports = { CjsModuleInterceptor };
