'use strict';

import { bootSdspa } from './sdspa/index.js';

if (typeof document !== 'undefined' && !globalThis.__RAWNODE_SDSPA_CONFIG__) {
  const node = document.getElementById('__RAWNODE_SDSPA_CONFIG__');
  if (node?.textContent) {
    try { globalThis.__RAWNODE_SDSPA_CONFIG__ = JSON.parse(node.textContent); }
    catch (error) {
      document.dispatchEvent(new CustomEvent('sdspa:config:error', { detail: { error } }));
    }
  }
}

const runtime = await bootSdspa();
export { runtime };
export default runtime;
