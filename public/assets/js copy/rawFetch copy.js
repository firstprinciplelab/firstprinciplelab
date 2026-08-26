// resources/assets/js/rawFetch.js
// Minimal browser-only WebSocket client wrapper used by resources/assets/js/live.js
"use strict";

export class WebSocketClient {
  constructor(url, opts = {}) {
    this.url = url;
    this.opts = opts;
    this.ws = null;

    this._handlers = {
      open: new Set(),
      close: new Set(),
      message: new Set(),
      error: new Set(),
    };

    this._queue = [];
    this._reconnect = opts.reconnect !== false;
    this._closedByUser = false;
    this._reconnectDelay = opts.reconnectDelay || 500;
    this._maxReconnectDelay = opts.maxReconnectDelay || 5000;
    this._timer = null;
  }

  on(event, fn) {
    if (!this._handlers[event]) return this;
    if (typeof fn === "function") this._handlers[event].add(fn);
    return this;
  }

  _emit(event, ...args) {
    const set = this._handlers[event];
    if (!set) return;
    for (const fn of set) {
      try { fn(...args); } catch (_) {}
    }
  }

  connect() {
    this._closedByUser = false;

    const openWs = () => {
      if (this._closedByUser) return;

      this.ws = new WebSocket(this.url);

      this.ws.addEventListener("open", () => {
        // flush queue
        while (this._queue.length) {
          try { this.ws.send(this._queue.shift()); } catch (_) { break; }
        }
        this._emit("open");
      });

      this.ws.addEventListener("close", () => {
        this._emit("close");

        if (!this._closedByUser && this._reconnect) {
          const d = Math.min(this._reconnectDelay, this._maxReconnectDelay);
          this._reconnectDelay = Math.min(this._reconnectDelay * 1.5, this._maxReconnectDelay);
          clearTimeout(this._timer);
          this._timer = setTimeout(openWs, d);
        }
      });

      this.ws.addEventListener("error", (e) => {
        this._emit("error", e);
      });

      this.ws.addEventListener("message", (ev) => {
        const raw = ev.data;

        // Parse JSON packets from RawNode WS server (usually ["event", data])
        if (typeof raw === "string") {
          try {
            this._emit("message", JSON.parse(raw));
            return;
          } catch {
            this._emit("message", raw);
            return;
          }
        }

        this._emit("message", raw);
      });
    };

    openWs();
    return this;
  }

  send(packet) {
    const data = typeof packet === "string" ? packet : JSON.stringify(packet);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(data);
      return;
    }

    this._queue.push(data);
  }

  close() {
    this._closedByUser = true;
    clearTimeout(this._timer);
    try { this.ws?.close(); } catch (_) {}
  }
}
