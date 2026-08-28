'use strict';

export class NotificationChannelRegistry {
  constructor() { this.channels = new Map(); }
  register(channel) {
    if (!channel?.name || typeof channel.deliver !== 'function') throw new TypeError('Notification channel requires name and deliver().');
    if (this.channels.has(channel.name)) throw new Error(`Notification channel '${channel.name}' is already registered.`);
    this.channels.set(channel.name, channel);
    return channel;
  }
  get(name) { return this.channels.get(String(name)) || null; }
  require(name) {
    const value = this.get(name);
    if (!value) throw new Error(`Notification channel '${name}' is not registered.`);
    return value;
  }
  snapshot() {
    return Object.freeze({ channels: [...this.channels.values()].map((channel) => channel.diagnostics?.() || { name: channel.name }) });
  }
}

export default NotificationChannelRegistry;
