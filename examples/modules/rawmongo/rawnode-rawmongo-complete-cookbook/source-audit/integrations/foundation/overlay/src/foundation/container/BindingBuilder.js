'use strict';

export class BindingBuilder {
  constructor(container, key) {
    this.container = container;
    this.key = key;
    this.definition = {
      kind: null,
      concrete: undefined,
      scope: 'transient',
      tags: [],
      aliases: [],
      decorators: [],
      interceptors: [],
      disposer: null,
      autoDispose: false,
      owner: undefined,
      eager: false,
      async: false,
    };
    this._registered = false;
  }

  toClass(Ctor) { this.definition.kind = 'class'; this.definition.concrete = Ctor; return this; }
  toFactory(factory) { this.definition.kind = 'factory'; this.definition.concrete = factory; return this; }
  toAsyncFactory(factory) { this.definition.kind = 'factory'; this.definition.concrete = factory; this.definition.async = true; return this; }
  toValue(value) { this.definition.kind = 'value'; this.definition.concrete = value; this.definition.scope = 'singleton'; return this; }

  singleton() { this.definition.scope = 'singleton'; return this; }
  transient() { this.definition.scope = 'transient'; return this; }
  requestScoped() { this.definition.scope = 'request'; return this; }
  scoped(name = 'request') { this.definition.scope = String(name || 'request'); return this; }
  inSingletonScope() { return this.singleton(); }
  inTransientScope() { return this.transient(); }
  inRequestScope() { return this.requestScoped(); }
  inScope(name) { return this.scoped(name); }

  tag(...tags) { this.definition.tags.push(...tags.flat().filter(Boolean)); return this; }
  alias(...aliases) { this.definition.aliases.push(...aliases.flat().filter((v) => v !== null && v !== undefined)); return this; }
  decorate(fn, priority = 0) { this.definition.decorators.push({ fn, priority }); return this; }
  intercept(fn) { this.definition.interceptors.push(fn); return this; }
  disposeWith(disposer) { this.definition.disposer = disposer; return this; }
  autoDispose(value = true) { this.definition.autoDispose = value === true; return this; }
  ownedBy(owner) { this.definition.owner = owner; return this; }
  eager(value = true) { this.definition.eager = value === true; return this; }

  register() {
    if (this._registered) return this.container;
    if (!this.definition.kind) {
      throw new Error(`BindingBuilder for '${String(this.key)}' requires toClass(), toFactory(), toAsyncFactory(), or toValue().`);
    }

    this.container._registerBuilderDefinition(this.key, this.definition);
    this._registered = true;
    return this.container;
  }

  done() { return this.register(); }
}

export default BindingBuilder;
