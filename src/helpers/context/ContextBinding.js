'use strict';
export class ContextBinding {
  constructor(runtime, context) { this.runtime = runtime; this.context = runtime.contextAdapter.current(context); Object.freeze(this); }
  invoke(name, ...args) { return this.runtime.invokeWithContext(this.context, name, ...args); }
  invokeAsync(name, ...args) { return this.runtime.invokeAsyncWithContext(this.context, name, ...args); }
  helper(name) { const definition = this.runtime.registry.resolve(name); return definition.async ? (...args) => this.invokeAsync(name, ...args) : (...args) => this.invoke(name, ...args); }
  service(key, fallback = null) { return this.context.service(key, fallback); }
}
export default ContextBinding;
