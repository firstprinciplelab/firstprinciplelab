'use strict';
const Module = require('node:module');

class Mock {
  constructor() {
    this._spies = [];
    this._mocks = new Map(); // for CJS Module._load
    this._origLoad = null;
    this._installed = false;
  }

  fn(impl) {
    const calls = [];
    /** @type {any} */
    function spyFn(...args) { calls.push(args); if (typeof impl === 'function') { return impl.apply(this, args); } }
    spyFn.__isMockFunction = true;
    spyFn.mock = { calls };
    spyFn.mockClear = function() { spyFn.mock.calls.length = 0; };
    return spyFn;
  }

  spyOn(obj, method) {
    if (!obj || typeof obj[method] !== 'function') { throw new Error('spyOn target/method invalid'); }
    const original = obj[method];
    const spy = this.fn(function(...args){ return original.apply(this, args); });
    obj[method] = spy;
    this._spies.push({ obj, method, original });
    return spy;
  }

  mockModule(specifier, factory) {
    if (this._installed === false) {
      this._origLoad = Module._load;
      const self = this;
      Module._load = function(request, parent, isMain) {
        if (self._mocks.has(request) === true) { return self._mocks.get(request)(); }
        return self._origLoad.call(this, request, parent, isMain);
      };
      this._installed = true;
    }
    this._mocks.set(specifier, factory);
  }

  restoreAll() {
    for (const s of this._spies) { s.obj[s.method] = s.original; }
    this._spies.length = 0;
    if (this._installed === true && this._origLoad) {
      Module._load = this._origLoad;
      this._installed = false;
      this._mocks.clear();
    }
  }
}

module.exports = { Mock };
