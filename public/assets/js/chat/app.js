'use strict';

import { bootChat } from './bootstrap.js';

function start() {
  try {
    bootChat();
  } catch (error) {
    console.error('[RawNode Chat] Boot failed.', error);
    const root = document.querySelector('[data-chat-app]');
    if (root) root.setAttribute('data-chat-boot-failed', 'true');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
