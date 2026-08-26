
'use strict';

export class KeywordRouter {
  constructor(options = {}) {
    this.routes = [];
    this.defaultHandler = options.defaultHandler || null;
  }
  keyword(pattern, handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('Inbound keyword handler must be a function');
    const mode = options.mode || (pattern instanceof RegExp ? 'regex' : 'exact');
    this.routes.push({ pattern, handler, mode, priority: Number(options.priority || 10), caseSensitive: options.caseSensitive === true });
    this.routes.sort((a, b) => a.priority - b.priority);
    return this;
  }
  prefix(pattern, handler, options = {}) { return this.keyword(pattern, handler, { ...options, mode: 'prefix' }); }
  regex(pattern, handler, options = {}) { return this.keyword(pattern, handler, { ...options, mode: 'regex' }); }
  fallback(handler) { if (typeof handler !== 'function') throw new TypeError('Inbound fallback handler must be a function'); this.defaultHandler = handler; return this; }
  async dispatch(message, context = {}) {
    const body = String(message.body || '').trim();
    for (const route of this.routes) {
      const candidate = route.caseSensitive ? body : body.toLowerCase();
      const expected = route.caseSensitive ? String(route.pattern) : String(route.pattern).toLowerCase();
      let match = false;
      if (route.mode === 'regex') match = route.pattern.test(body);
      else if (route.mode === 'prefix') match = candidate.startsWith(expected);
      else match = candidate === expected;
      if (match) return { matched: true, route, result: await route.handler(message, context) };
    }
    return { matched: false, route: null, result: this.defaultHandler ? await this.defaultHandler(message, context) : undefined };
  }
  snapshot() { return { routes: this.routes.map((route) => ({ pattern: String(route.pattern), mode: route.mode, priority: route.priority })), hasDefault: !!this.defaultHandler }; }
}

export default KeywordRouter;
