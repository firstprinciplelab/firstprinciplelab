'use strict';
export class RouteCollection {
  constructor() { this.routes = []; this.names = new Map(); }
  add(route) { this.routes.push(route); if (route.routeName) this.names.set(route.routeName, route); return route; }
  named(name) { return this.names.get(String(name)) || null; }
  list() { return this.routes.slice(); }
}
export default RouteCollection;
