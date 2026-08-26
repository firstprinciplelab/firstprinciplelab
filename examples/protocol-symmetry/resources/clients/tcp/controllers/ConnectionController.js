'use strict';
export default class ConnectionController {
  connected(request) { console.log('[TCP] connected', request.payload || request.meta); }
  disconnected(request) { console.log('[TCP] disconnected', request.payload || request.meta); }
  error(request) { console.error('[TCP] error', request.payload); }
}
