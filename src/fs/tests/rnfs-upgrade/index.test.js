'use strict';


export const created = [];

export function createRNFS(config = {}) {
  const instance = {
    config,
    _ready: false,
    mounts: new Map(Object.entries(config.mounts || {}).map(([name, mount]) => [name, {
      name,
      scheme: mount.scheme,
      driverName: mount.driver,
      config: mount,
      driver: {
        readOnly: mount.readOnly === true,
        capabilities: new Set(['read', 'write', 'stat', 'list']),
        closeCalled: false,
        close() { this.closeCalled = true; },
      },
    }])),
    async init() { this._ready = true; this.initCalled = true; return this; },
    async close() { this._ready = false; this.closeCalled = true; },
    snapshotMetrics() { return { counters: { ok: 1 }, gauges: {}, histograms: {} }; },
    prometheusMetrics() { return 'rawnode_fs_ok 1\n'; },
    async write(uri, input, opts) { this.lastWrite = { uri, input, opts }; return { ok: true, uri }; },
    async read(uri, opts) { this.lastRead = { uri, opts }; return null; },
    async remove(uri, opts) { this.lastRemove = { uri, opts }; return true; },
    async exists(uri) { this.lastExists = uri; return true; },
    async stat(uri) { return { uri, size: 0 }; },
    async list(uri) { return [{ uri }]; },
    async presign(uri, opts) { return { url: `signed:${uri}`, ...opts }; },
    async setMetadata(uri, patch) { return { uri, ...patch }; },
    async getMetadata(uri) { return { uri }; },
    async search(filter) { return [filter]; },
    on() {},
  };
  created.push(instance);
  return instance;
}




