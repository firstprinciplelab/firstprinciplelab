import { SdspaLifecycleError } from '../support/errors.js';

const TRANSITIONS = Object.freeze({
  idle: ['intercepted'],
  intercepted: ['fetching', 'cancelled', 'failed'],
  fetching: ['validated', 'cancelled', 'failed'],
  validated: ['preparing', 'cancelled', 'failed'],
  preparing: ['leaving', 'cancelled', 'failed'],
  leaving: ['committing', 'cancelled', 'failed'],
  committing: ['activating', 'failed'],
  activating: ['ready', 'failed'],
  ready: ['idle', 'intercepted'],
  failed: ['idle', 'intercepted'],
  cancelled: ['idle', 'intercepted'],
});

export class NavigationStateMachine {
  constructor(options = {}) {
    this.state = 'idle';
    this.current = null;
    this.sequence = 0;
    this.history = [];
    this.limit = Math.max(10, Number(options.historyLimit || 200));
    this.onTransition = options.onTransition || null;
  }

  begin(metadata = {}) {
    if (!['idle', 'ready', 'failed', 'cancelled'].includes(this.state)) this.cancel('superseded');
    const navigation = {
      id: metadata.id || `navigation-${Date.now()}-${++this.sequence}`,
      state: 'intercepted',
      startedAt: performance.now(),
      finishedAt: null,
      metadata: { ...metadata },
      timeline: [],
    };
    this.current = navigation;
    this.state = 'intercepted';
    this._record(navigation, 'intercepted');
    return navigation;
  }

  transition(next, data = {}) {
    if (!this.current) throw new SdspaLifecycleError(`Cannot transition SDSPA navigation to '${next}' without an active navigation.`, { code: 'SDSPA_NAVIGATION_NOT_ACTIVE' });
    if (!TRANSITIONS[this.state]?.includes(next)) {
      throw new SdspaLifecycleError(`Invalid SDSPA navigation transition '${this.state}' -> '${next}'.`, {
        code: 'SDSPA_NAVIGATION_TRANSITION_INVALID',
        navigationId: this.current.id,
        details: { from: this.state, to: next },
      });
    }
    this.state = next;
    this.current.state = next;
    this._record(this.current, next, data);
    if (['ready', 'failed', 'cancelled'].includes(next)) {
      this.current.finishedAt = performance.now();
      this.current.durationMs = this.current.finishedAt - this.current.startedAt;
    }
    return this.current;
  }

  ready(data = {}) { return this.transition('ready', data); }
  fail(error) { return this.transition('failed', { error: serializeError(error) }); }
  cancel(reason = 'cancelled') {
    if (!this.current || ['ready', 'failed', 'cancelled', 'idle'].includes(this.state)) return this.current;
    return this.transition('cancelled', { reason });
  }
  reset() {
    if (!['ready', 'failed', 'cancelled', 'idle'].includes(this.state)) throw new SdspaLifecycleError('Cannot reset an active SDSPA navigation.', { code: 'SDSPA_NAVIGATION_RESET_INVALID' });
    this.state = 'idle';
    this.current = null;
  }
  assert(navigation) {
    if (!navigation || this.current?.id !== navigation.id) {
      const error = new Error('SDSPA navigation was superseded.');
      error.name = 'AbortError';
      error.code = 'SDSPA_NAVIGATION_SUPERSEDED';
      throw error;
    }
  }
  snapshot() { return { state: this.state, current: this.current ? cloneNavigation(this.current) : null, history: this.history.map(cloneNavigation) }; }

  _record(navigation, state, data = {}) {
    const item = { state, at: performance.now(), offsetMs: performance.now() - navigation.startedAt, data: { ...data } };
    navigation.timeline.push(item);
    this.onTransition?.(state, navigation, data);
    if (['ready', 'failed', 'cancelled'].includes(state)) {
      this.history.push(navigation);
      while (this.history.length > this.limit) this.history.shift();
    }
  }
}
function serializeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
function cloneNavigation(value) { return { ...value, metadata: { ...value.metadata }, timeline: value.timeline.map((entry) => ({ ...entry, data: { ...entry.data } })) }; }
export default NavigationStateMachine;
