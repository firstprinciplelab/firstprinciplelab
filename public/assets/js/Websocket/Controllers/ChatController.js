'use strict';

export default class ChatController {
  connected(request) {
    console.log('Connected to WebSocket namespace:', request.namespace);
  }

  ready(request) {
    console.log('Chat ready:', request.payload);
  }

  message(request) {
    document.dispatchEvent(
      new CustomEvent('chat:message', {
        detail: request.payload,
      }),
    );
  }

  routeError(request) {
    console.error('WebSocket route error:', request.payload);
  }

  disconnected(request) {
    console.log('WebSocket disconnected:', request.payload);
  }
}
