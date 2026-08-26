'use strict';
import { LiveComponent, action } from '#live';
export default class LifecycleProbe extends LiveComponent {
  static key = 'lifecycle-probe';
  static explicitActions = true;
  static actions = { touch: action() };
  constructor(ctx = {}) { super(ctx); this.trace = ctx.trace || []; this.trace.push('construct'); }
  async boot() { this.trace.push('boot'); }
  async mount(props = {}) { this.trace.push('mount:before'); await super.mount({ value: Number(props.value || 0) }); this.trace.push('mount:after'); }
  hydrate(data) { this.trace.push('hydrate'); return super.hydrate(data); }
  async hydrated() { this.trace.push('hydrated'); }
  async beforeAction(ctx) { this.trace.push(`beforeAction:${ctx.action}`); }
  touch() { this.trace.push('handler:touch'); this.state.value += 1; this.dispatchBrowserEvent('probe:touched', { value: this.state.value }); }
  async afterAction(ctx) { this.trace.push(`afterAction:${ctx.action}`); }
  async rendering() { this.trace.push('rendering'); }
  async rendered() { this.trace.push('rendered'); }
  async dehydrateHook() { this.trace.push('dehydrateHook'); }
  async destroy() { this.trace.push('destroy'); }
  async renderInner() { return `<output>${this.state.value}</output>`; }
}
