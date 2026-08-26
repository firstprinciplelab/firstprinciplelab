'use strict';
module.exports = {
  defineConfig(value) { return value; },
  async load(options) {
    const { ConfigLoader } = await import('../../config/ConfigLoader.mjs');
    return new ConfigLoader({ cwd: options?.cwd || process.cwd(), env: options?.env || process.env }).load(options || {});
  },
};
