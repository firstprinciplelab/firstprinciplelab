export class EventBus {
  constructor(options = {}) {
    this.namespace = String(options.namespace || 'sdspa');
    this.target = options.target || new EventTarget();
    this.document = options.document || globalThis.document || null;
  }

  on(name, listener, options) {
    this.target.addEventListener(name, listener, options);
    return () => this.target.removeEventListener(name, listener, options);
  }
  once(name, listener) { return this.on(name, listener, { once: true }); }
  off(name, listener, options) { this.target.removeEventListener(name, listener, options); }
  emit(name, detail = {}, options = {}) {
    const event = new CustomEvent(name, { detail, cancelable: options.cancelable === true });
    this.target.dispatchEvent(event);
    if (options.document !== false && this.document) {
      this.document.dispatchEvent(new CustomEvent(name, { detail, cancelable: false }));
    }
    return !event.defaultPrevented;
  }
  async emitAsync(name, detail = {}, options = {}) {
    const tasks = [];
    const payload = { ...detail, waitUntil(promise) { tasks.push(Promise.resolve(promise)); } };
    const allowed = this.emit(name, payload, options);
    if (tasks.length) await Promise.all(tasks);
    return allowed;
  }
}
export default EventBus;
