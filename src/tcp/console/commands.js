'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CAPABILITY, PROTOCOL_VERSION } from '../protocol/constants.js';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function output(value, options = {}) { if (options.json) return value; return value; }

class BaseCommand {
  constructor(app = null) { this.app = app; }
  manager() { return safeResolve(this.app, 'tcp.manager'); }
}

export class TcpDoctorCommand extends BaseCommand {
  static signature = 'tcp:doctor';
  signature = TcpDoctorCommand.signature;
  description = 'Inspect RawNode TCP configuration, lifecycle, pressure, and protocol support.';
  async handle(args = {}, options = {}) {
    const manager = this.manager();
    const result = {
      ok: true,
      node: process.version,
      zeroDependencies: true,
      manager: manager?.snapshot?.() || null,
      health: manager?.health?.() || null,
      protocol: { versions: Object.values(PROTOCOL_VERSION), capabilities: Object.values(CAPABILITY) },
      checks: [
        { name: 'node-version', ok: Number(process.versions.node.split('.')[0]) >= 20 },
        { name: 'manager-registered', ok: !!manager },
      ],
    };
    result.ok = result.checks.every((check) => check.ok);
    return output(result, options);
  }
}

export class TcpRoutesCommand extends BaseCommand {
  static signature = 'tcp:routes';
  signature = TcpRoutesCommand.signature;
  description = 'List compiled TCP RPC routes.';
  async handle(args = {}, options = {}) {
    const name = args.connection || options.connection || 'default';
    const router = this.manager()?.router?.(name);
    return output({ connection: name, routes: router?.routes?.list?.() || router?.router?.list?.() || [] }, options);
  }
}

export class TcpConnectionsCommand extends BaseCommand {
  static signature = 'tcp:connections';
  signature = TcpConnectionsCommand.signature;
  description = 'Show safe TCP connection summaries.';
  async handle(args = {}, options = {}) {
    const name = args.connection || options.connection || 'default';
    const server = this.manager()?.server?.(name);
    return output({ connection: name, address: server?.address?.() || null, connections: server?.connectionsSnapshot?.({ includeMetadata: false }) || [] }, options);
  }
}

export class TcpEventsCommand extends BaseCommand {
  static signature = 'tcp:events';
  signature = TcpEventsCommand.signature;
  description = 'List registered TCP socket events, schemas, policies, and namespaces.';
  async handle(args = {}, options = {}) {
    const name = args.connection || options.connection || 'default';
    const skin = this.manager()?.skin?.(name);
    return output({ connection: name, ...(skin?.eventsSnapshot?.() || { registered: [], listeners: [], namespaces: [] }) }, options);
  }
}

export class TcpProtocolCommand extends BaseCommand {
  static signature = 'tcp:protocol';
  signature = TcpProtocolCommand.signature;
  description = 'Show supported TCP protocol versions and capabilities.';
  async handle(_args = {}, options = {}) {
    return output({ name: 'rawnode-tcp', versions: Object.values(PROTOCOL_VERSION), capabilities: Object.values(CAPABILITY), legacyFrames: ['v1', 'v2'], enterpriseFrame: 'v3' }, options);
  }
}

export class TcpBenchCommand extends BaseCommand {
  static signature = 'tcp:bench';
  signature = TcpBenchCommand.signature;
  description = 'Run the built-in loopback TCP acknowledgement benchmark.';
  async handle(args = {}, options = {}) {
    const { runBenchmark } = await import('../benchmarks/run.js');
    return runBenchmark({ iterations: Number(args.iterations || options.iterations) || 1000, concurrency: Number(args.concurrency || options.concurrency) || 16 });
  }
}

async function generate(relative, source, options = {}) {
  const destination = path.resolve(options.cwd || process.cwd(), relative);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, source, { flag: options.force ? 'w' : 'wx' });
  return { created: destination };
}

export class MakeTcpControllerCommand extends BaseCommand {
  static signature = 'make:tcp-controller';
  signature = MakeTcpControllerCommand.signature;
  description = 'Generate a TCP RPC controller.';
  async handle(args = {}, options = {}) {
    const name = String(args.name || options.name || 'ExampleController').replace(/[^A-Za-z0-9_$]/g, '');
    return generate(`app/Tcp/Controllers/${name}.js`, `'use strict';\n\nexport default class ${name} {\n  async handle(req, res) {\n    return res.json({ ok: true });\n  }\n}\n`, options);
  }
}

export class MakeTcpHandlerCommand extends BaseCommand {
  static signature = 'make:tcp-handler';
  signature = MakeTcpHandlerCommand.signature;
  description = 'Generate a TCP event handler.';
  async handle(args = {}, options = {}) {
    const name = String(args.name || options.name || 'ExampleHandler').replace(/[^A-Za-z0-9_$]/g, '');
    return generate(`app/Tcp/Handlers/${name}.js`, `'use strict';\n\nexport default class ${name} {\n  async handle(data, socket, ack, context) {\n    await ack?.({ ok: true });\n  }\n}\n`, options);
  }
}

export class MakeTcpMiddlewareCommand extends BaseCommand {
  static signature = 'make:tcp-middleware';
  signature = MakeTcpMiddlewareCommand.signature;
  description = 'Generate TCP middleware.';
  async handle(args = {}, options = {}) {
    const name = String(args.name || options.name || 'ExampleMiddleware').replace(/[^A-Za-z0-9_$]/g, '');
    return generate(`app/Tcp/Middleware/${name}.js`, `'use strict';\n\nexport default class ${name} {\n  async handle(context, next) {\n    return next();\n  }\n}\n`, options);
  }
}

export class MakeTcpPolicyCommand extends BaseCommand {
  static signature = 'make:tcp-policy';
  signature = MakeTcpPolicyCommand.signature;
  description = 'Generate a TCP event or room authorization policy.';
  async handle(args = {}, options = {}) {
    const name = String(args.name || options.name || 'ExamplePolicy').replace(/[^A-Za-z0-9_$]/g, '');
    return generate(`app/Tcp/Policies/${name}.js`, `'use strict';\n\nexport default class ${name} {\n  async allows(action, subject, context) {\n    return true;\n  }\n}\n`, options);
  }
}

export const COMMANDS = Object.freeze({
  [TcpDoctorCommand.signature]: TcpDoctorCommand,
  [TcpRoutesCommand.signature]: TcpRoutesCommand,
  [TcpEventsCommand.signature]: TcpEventsCommand,
  [TcpConnectionsCommand.signature]: TcpConnectionsCommand,
  [TcpProtocolCommand.signature]: TcpProtocolCommand,
  [TcpBenchCommand.signature]: TcpBenchCommand,
  [MakeTcpControllerCommand.signature]: MakeTcpControllerCommand,
  [MakeTcpHandlerCommand.signature]: MakeTcpHandlerCommand,
  [MakeTcpMiddlewareCommand.signature]: MakeTcpMiddlewareCommand,
  [MakeTcpPolicyCommand.signature]: MakeTcpPolicyCommand,
});
