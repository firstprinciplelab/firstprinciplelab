'use strict';

export class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];

  constructor(url, protocols = undefined) {
    this.url = url;
    this.protocols = protocols;
    this.readyState = FakeWebSocket.CONNECTING;
    this.bufferedAmount = 0;
    this.sent = [];
    this.onopen = null;
    this.onclose = null;
    this.onerror = null;
    this.onmessage = null;
    FakeWebSocket.instances.push(this);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  send(payload) {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('FakeWebSocket is not open.');
    }
    this.sent.push(payload);
  }

  receive(payload) {
    this.onmessage?.({ data: payload });
  }

  close(code = 1000, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  fail(error = new Error('fake websocket error')) {
    this.onerror?.(error);
  }

  static reset() {
    this.instances.length = 0;
  }
}

export function latestSocket() {
  return FakeWebSocket.instances.at(-1) || null;
}

export function openClient(client) {
  client.connect();
  const ws = latestSocket();
  ws.open();
  return ws;
}

export function packet(value) {
  return JSON.stringify(value);
}

export function parseSent(ws, index = -1) {
  const value = index < 0 ? ws.sent.at(index) : ws.sent[index];
  return JSON.parse(value);
}

export async function tick() {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}
