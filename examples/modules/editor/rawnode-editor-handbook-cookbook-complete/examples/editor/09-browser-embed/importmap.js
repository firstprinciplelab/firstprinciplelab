'use strict';

export default {
  imports: {
    '#editor-client': '/assets/js/editor/client.js',
    '#reactivity': '/assets/js/reactive/libs/reactivity.js',
    '#domx': '/assets/js/reactive/libs/domx.js',
    '#rawsocket-client': '/assets/js/rawnode-ws-client/index.js',
  },
  diagnostics: {
    require: ['#editor-client', '#reactivity', '#domx', '#rawsocket-client'],
  },
};
