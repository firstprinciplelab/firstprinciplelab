'use strict';

import {
  previousRoom,
  readChatConfig,
  resolveClientIdentity,
} from './config.js';
import ChatStore from './state/ChatStore.js';
import MessageQueue from './services/MessageQueue.js';
import NotificationService from './services/NotificationService.js';
import ChatSocketService from './services/ChatSocketService.js';
import ChatView from './views/ChatView.js';

export function bootChat() {
  globalThis.RawNodeChat?.destroy?.();

  const config = readChatConfig();
  const identity = resolveClientIdentity(config);
  const preferredRoom = previousRoom(config.defaultRoom);

  const store = new ChatStore({
    currentUser: config.currentUser,
    preferredRoom,
    activeRoom: null,
    rooms: config.initialRooms,
    serverReady: config.serverReady,
    storageReady: config.storageReady,
    serverState: config.serverState,
    serverError: config.serverError,
  });

  const notifications = new NotificationService();
  const queue = new MessageQueue(store, config.browserQueue);
  const service = new ChatSocketService({
    config,
    identity,
    preferredRoom,
    store,
    queue,
    notifications,
  });

  const runtime = {
    config,
    identity,
    preferredRoom,
    store,
    queue,
    service,
    notifications,
    view: null,
  };

  const view = new ChatView(runtime).mount();
  runtime.view = view;
  service.runtime.view = view;

  if (!config.serverReady) {
    const error = Object.assign(
      new Error(
        config.serverError?.message
        || 'The RawNode Chat backend is not ready.',
      ),
      {
        code: config.serverError?.code || 'CHAT_BACKEND_NOT_READY',
        retryable: config.serverError?.retryable === true,
      },
    );
    store.setConnection('failed', {
      lastErrorCode: error.code,
      lastError: error.message,
    });
    store.pushError(error);
  } else if (!identity.authenticated && config.allowGuests === false) {
    const error = Object.assign(
      new Error('Guest access is disabled. Sign in before opening chat.'),
      { code: 'CHAT_GUESTS_DISABLED' },
    );
    store.setConnection('failed', {
      lastErrorCode: error.code,
      lastError: error.message,
    });
    store.pushError(error);
  } else {
    service.connect();
  }

  const lifecycle = new AbortController();
  let destroyed = false;

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    lifecycle.abort();
    view.destroy();
    service.destroy();
    queue.destroy();
    notifications.destroy();

    if (globalThis.RawNodeChat?.destroy === destroy) {
      try {
        delete globalThis.RawNodeChat;
      } catch {
        globalThis.RawNodeChat = null;
      }
    }
  };

  window.addEventListener('pagehide', destroy, {
    once: true,
    signal: lifecycle.signal,
  });

  document.addEventListener('rawnode:sdspa:before', destroy, {
    once: true,
    signal: lifecycle.signal,
  });

  const api = Object.freeze({ ...runtime, destroy });
  globalThis.RawNodeChat = api;
  return api;
}

export default bootChat;
