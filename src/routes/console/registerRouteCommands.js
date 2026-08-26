'use strict';

// src/routes/console/registerRouteCommands.js
import { RouteListCommand } from './RouteListCommand.js';
import { RouteDoctorCommand } from './RouteDoctorCommand.js';
import { WsRoutesCommand, TcpApplicationRoutesCommand, UdpRoutesCommand } from './ProtocolRoutesCommand.js';
import { MakeWsControllerCommand, MakeTcpApplicationControllerCommand, MakeUdpControllerCommand } from './MakeProtocolControllerCommand.js';
import { MakeWsMiddlewareCommand, MakeUdpMiddlewareCommand, MakeWsPolicyCommand, MakeUdpPolicyCommand } from './MakeProtocolMiddlewareCommand.js';
import { WsClientRoutesCommand } from './WsClientRoutesCommand.js';

export const ROUTE_COMMANDS = Object.freeze([
  RouteListCommand, RouteDoctorCommand, WsRoutesCommand, WsClientRoutesCommand, TcpApplicationRoutesCommand, UdpRoutesCommand,
  MakeWsControllerCommand, MakeTcpApplicationControllerCommand, MakeUdpControllerCommand,
  MakeWsMiddlewareCommand, MakeUdpMiddlewareCommand, MakeWsPolicyCommand, MakeUdpPolicyCommand,
]);

export function registerRouteCommands(app, options = {}) {
  const registered = [];
  for (const Command of ROUTE_COMMANDS) {
    const instance = new Command(app);
    const name = String(instance.signature).split(/\s+/)[0];
    if (has(app, `command.${name}`) || hasCommand(app, name)) continue;
    const key = `command.${name}`;
    bind(app, key, () => new Command(app));
    try { (app.container || app).tag?.(key, 'console.command'); } catch {}
    registered.push(name);
  }
  return options.instances ? registered.map((name) => app.resolve?.(`command.${name}`)) : registered;
}
function bind(app, key, factory) { if (typeof app.singleton === 'function') return app.singleton(key, factory); if (typeof app.container?.singleton === 'function') return app.container.singleton(key, factory); return app.bind?.(key, factory); }
function has(app, key) { try { return app.has?.(key) || app.container?.has?.(key) || false; } catch { return false; } }
function hasCommand(app, name) { try { return app.resolve?.('console.registry')?.has?.(name) || false; } catch { return false; } }
export default registerRouteCommands;


