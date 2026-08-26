'use strict';

export class HttpRecorder {
  constructor(client) {
    this.client = client;
    this.entries = [];
    this.off = [];
    const listen = (event) => {
      const handler = (payload) => this.entries.push({ event, at: Date.now(), payload });
      client.on(event, handler);
      this.off.push(() => client.off(event, handler));
    };
    for (const event of ['request', 'response', 'error', 'retry']) listen(event);
  }
  all(event = null) { return event ? this.entries.filter((entry) => entry.event === event) : this.entries.slice(); }
  clear() { this.entries.length = 0; }
  close() { for (const off of this.off.splice(0)) off(); }
}
