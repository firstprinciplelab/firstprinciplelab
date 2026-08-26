'use strict';

// src/routes/console/RouteListCommand.js
export class RouteListCommand {
  constructor(app) { this.app = app; this.signature = 'route:list {--protocol=} {--json}'; this.description = 'List RawNode HTTP, WebSocket, TCP, and UDP application routes.'; }
  async handle(options = {}) { const manager = this.app?.resolve?.('routes.manager') || this.app?.resolve?.('routes'); const protocol = options.protocol || options['protocol']; const routes = manager?.list?.({ protocol }) || []; if (options.json) return routes; return routes.map((route) => ({ protocol: route.protocol, kind: route.kind, name: route.name || '', matcher: matcher(route.matcher), middleware: route.middleware?.join?.(', ') || '' })); }
}
function matcher(value = {}) { return value.path || value.event || `${value.method || ''} ${value.path || ''}`.trim() || value.namespace || JSON.stringify(value); }
export default RouteListCommand;


