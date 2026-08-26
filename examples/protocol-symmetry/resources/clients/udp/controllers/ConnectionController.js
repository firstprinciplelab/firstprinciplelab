'use strict';
export default class ConnectionController {
  connected(request) { console.log('[UDP] connected', request.payload); }
  validated(request) { console.log('[UDP] peer validated', request.payload); }
  disconnected(request) { console.log('[UDP] disconnected', request.payload); }
  error(request) { console.error('[UDP] error', request.payload); }
}
