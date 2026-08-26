'use strict';
// src/submodules/config-manager/sources/http-pull.js
export default function httpPull(cm, http, spec) {
  let etag = null, lastMod = null, timer = null;
  const itv = (spec.intervalMs | 0) > 0 ? spec.intervalMs : 15000;

  async function tick() {
    const headers = {};
    if (etag) headers['if-none-match'] = etag;
    if (lastMod) headers['if-modified-since'] = lastMod;

    try {
      const res = await http.get(spec.url, { headers });
      if (res.status === 304) {
        cm.push({ type: 'noop', source: { kind:'http', name: spec.name } });
      } else if (res.status === 200 && res.body) {
        // JSONC stripping courtesy of HttpService.fetchJSON is available;
        // here we parse directly for brevity.
        const { value } = await http.fetchJSON(spec.url, { headers });
        cm.write({ op: 'merge', value, scope: 'runtime', _source: { kind:'http', name: spec.name } });
        etag = res.headers && res.headers.etag;
        lastMod = res.headers && res.headers['last-modified'];
      }
    } catch (e) {
      cm.emit('source:error', { kind:'http', name: spec.name, error: e });
    } finally {
      timer = setTimeout(tick, itv);
    }
  }
  tick();
  return { close() { if (timer) clearTimeout(timer); } };
};


