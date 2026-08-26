'use strict';

import { readChatConfig, resolveClientIdentity, previousRoom } from './config.js';
import ChatStore from './state/ChatStore.js';
import MessageQueue from './services/MessageQueue.js';
import NotificationService from './services/NotificationService.js';
import ChatSocketService from './services/ChatSocketService.js';
import ChatView from './views/ChatView.js';
import ChatGapDetector from './recovery/ChatGapDetector.js';

export function bootChat() {
  globalThis.RawNodeChat?.destroy?.();

  const config = readChatConfig();
  const identity = resolveClientIdentity(config);
 
    const store = new ChatStore({
    currentUser:
      config.currentUser ||
      localChatUser(identity),

    activeRoom:
      previousRoom(
        config.defaultRoom,
      ),

    rooms:
      config.initialRooms,
  });
  const notifications = new NotificationService();
  const queue = new MessageQueue(store, {
    key: config.browser.outboxKey,
    maximumItems: config.browser.maximumItems,
    maximumBytes: config.browser.maximumBytes,
    retentionMs: config.browser.retentionMs,
    maximumAttempts: config.browser.maximumAttempts,
    leaseMs: config.browser.leaseMs,
  });
  let service = null;
  const gapDetector = new ChatGapDetector({
    enabled: config.browser.gapRecovery,
    onGap: (diagnostic) => {
      store.patchDiagnostics({ lastSequenceGap: diagnostic });
      void service?.recoverGap?.(diagnostic).catch(() => {});
    },
  });
  service = new ChatSocketService({ config, identity, store, queue, notifications, gapDetector });
  const runtime = { config, identity, store, queue, service, notifications, gapDetector, view: null };
  const view = new ChatView(runtime).mount();
  runtime.view = view;
  service.runtime.view = view;

  if (!view.requireGuestIdentity(identity)) service.connect();

  const lifecycle = new AbortController();
  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    lifecycle.abort();
    view.destroy();
    service.destroy();
    queue.destroy?.();
    notifications.destroy();
    if (globalThis.RawNodeChat?.destroy === destroy) {
      try { delete globalThis.RawNodeChat; } catch { globalThis.RawNodeChat = null; }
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
function localChatUser(
  identity,
) {
  if (
    !identity?.clientId &&
    !identity?.displayName
  ) {
    return null;
  }

  return Object.freeze({
    id:
      identity.userId ||
      (
        identity.clientId
          ? `guest:${identity.clientId}`
          : null
      ),

    displayName:
      identity.displayName ||
      'Guest',

    guest:
      identity.authenticated !== true,

    avatarUrl:
      null,
  });
}

export default bootChat;
