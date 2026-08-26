'use strict';

import {
  signal,
  effect,
} from '#reactivity';
import {
  RawSocketClient,
} from '#ws';

const connectionState = signal('idle');

const socket = new RawSocketClient(
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`,
  { autoConnect: false },
);

socket.on?.('open', () => connectionState.set('open'));
socket.on?.('close', () => connectionState.set('closed'));
socket.on?.('error', () => connectionState.set('error'));

effect(() => {
  document.documentElement.dataset.wsState = connectionState();
});

socket.connect();
