'use strict';

export class TestBuilder {
  constructor(registry, name, handler, options = {}) {
    this.registry = registry;
    this.name = name;
    this.handler = handler;
    this.options = { ...options };
    this.committed = false;
  }

  tag(...tags) { this.options.tags = [...(this.options.tags || []), ...tags.flat().filter(Boolean)]; return this; }
  timeout(value) { this.options.timeout = value; return this; }
  retry(count, options = {}) { this.options.retries = count; Object.assign(this.options, options); return this; }
  concurrent(value = true) { this.options.concurrent = value; return this; }
  sequential() { this.options.concurrent = false; return this; }
  fails(value = true) { this.options.expectedFailure = value; return this; }
  skip(value = true) { if (value) this.options.mode = 'skip'; return this; }
  only(value = true) { if (value) this.options.mode = 'only'; return this; }
  todo(value = true) { if (value) this.options.mode = 'todo'; return this; }
  using(...fixtures) { this.options.fixtures = [...(this.options.fixtures || []), ...fixtures.flat().filter(Boolean)]; return this; }
  meta(value) { this.options.meta = { ...(this.options.meta || {}), ...(value || {}) }; return this; }

  register() {
    if (!this.committed) {
      this.committed = true;
      this.registry.test(this.name, this.handler, this.options);
    }
    return this;
  }
}
