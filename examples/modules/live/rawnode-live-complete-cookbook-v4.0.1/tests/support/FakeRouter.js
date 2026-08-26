'use strict';
class RouteRecord {
  constructor(method, path, handler, options = {}) { this.method = method; this.path = path; this.handler = handler; this.options = options; this.routeName = options.name || null; }
  name(value) { this.routeName = String(value); return this; }
}
export class FakeRouter {
  constructor() { this.routes = []; }
  live(path, component, options = {}) { const record = new RouteRecord('LIVE', path, component, options); this.routes.push(record); return record; }
  get(path, handler, options = {}) { const record = new RouteRecord('GET', path, handler, options); this.routes.push(record); return record; }
  post(path, handler, options = {}) { const record = new RouteRecord('POST', path, handler, options); this.routes.push(record); return record; }
  reset() { this.routes.length = 0; }
}
const Router = new FakeRouter();
export { Router };
export default Router;
