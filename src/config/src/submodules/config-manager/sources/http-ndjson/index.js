'use strict';
// src/submodules/config-manager/sources/http-ndjson.js
export default async function httpNDJSON(cm, http, spec) {
  await http.fetchNDJSON(spec.url, (item) => {
    const rec = (typeof item === 'string') ? JSON.parse(item) : item;
    cm.write(Object.assign({}, rec, { _source:{ kind:'ndjson', name:spec.name } }));
  }, { maxLineBytes: 1024 * 1024 });
  return { close() {} };
};


