'use strict';

/** Adapter over the active RawNode Events service; it never creates another bus. */
export default class EditorEventBus {
  constructor(events = null) { this.events = events; }

  async emit(name, payload) {
    if (!this.events) return false;
    if (typeof this.events.dispatchAsync === 'function') return this.events.dispatchAsync(name, payload);
    if (typeof this.events.emitAsync === 'function') return this.events.emitAsync(name, payload);
    if (typeof this.events.dispatch === 'function') return this.events.dispatch(name, payload);
    if (typeof this.events.emit === 'function') return this.events.emit(name, payload);
    return false;
  }

  on(name, listener) {
    if (!this.events || typeof listener !== 'function') return () => {};
    if (typeof this.events.on === 'function') {
      const result = this.events.on(name, listener);
      if (typeof result === 'function') return result;
      return () => this.events.off?.(name, listener) ?? this.events.removeListener?.(name, listener);
    }
    if (typeof this.events.listen === 'function') {
      const result = this.events.listen(name, listener);
      if (typeof result === 'function') return result;
      return () => this.events.forget?.(name, listener);
    }
    return () => {};
  }
}
