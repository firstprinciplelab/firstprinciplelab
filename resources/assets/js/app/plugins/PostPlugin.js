'use strict';

// resources/assets/js/app/plugins/PostPlugin.js
export default Object.freeze({
  name: 'post',
  async register({ provide }) { provide?.('post', Object.freeze({ ready: true })); },
  async start() {},
  async stop() {},
});
