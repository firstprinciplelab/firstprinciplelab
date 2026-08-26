'use strict';

import path from 'node:path';
import { access, mkdir, writeFile } from 'node:fs/promises';

const PROTOCOLS = Object.freeze({
  ws: { directory: 'Websocket', alias: '#ws-controllers', facade: 'Ws' },
  tcp: { directory: 'Tcp', alias: '#tcp-controllers', facade: 'Tcp' },
  udp: { directory: 'Udp', alias: '#udp-controllers', facade: 'Udp' },
});

export function assertClassName(input) {
  const name = String(input || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!name || name.includes('..') || !/^(?:[A-Za-z_$][A-Za-z0-9_$]*\/)*[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) throw new Error(`Unsafe class name '${input || ''}'.`);
  return name;
}
export function protocolDefinition(protocol) { const definition = PROTOCOLS[protocol]; if (!definition) throw new Error(`Unsupported protocol '${protocol}'.`); return definition; }

export async function createClassFile(options = {}) {
  const root = path.resolve(options.rootPath || process.cwd());
  const name = assertClassName(options.name);
  const segments = name.split('/');
  const className = segments.pop();
  const directory = path.join(root, options.directory, ...segments);
  const file = path.join(directory, `${className}.js`);
  if (!options.force && await exists(file)) throw Object.assign(new Error(`File already exists: ${file}`), { code: 'ROUTE_GENERATOR_EXISTS' });
  await mkdir(directory, { recursive: true });
  await writeFile(file, options.render(className), { encoding: 'utf8', flag: options.force ? 'w' : 'wx' });
  return { file, className, created: true };
}
async function exists(file) { try { await access(file); return true; } catch { return false; } }

export function controllerTemplate(protocol, className) {
  protocolDefinition(protocol);
  return `'use strict';\n\nimport Controller from './Controller.js';\n\nexport default class ${className} extends Controller {\n  async handle(request, _response) {\n    return { ok: true, protocol: '${protocol}', requestId: request.id ?? null };\n  }\n}\n`;
}
export function middlewareTemplate(protocol, className) {
  return `'use strict';\n\nexport default class ${className} {\n  static protocols = ['${protocol}'];\n\n  async handle(context, next) {\n    // Authenticate, authorize, validate, or enrich context here.\n    return await next();\n  }\n}\n`;
}
export function policyTemplate(_protocol, className) {
  return `'use strict';\n\nexport default class ${className} {\n  async allows(user, resource, context) {\n    return Boolean(user);\n  }\n}\n`;
}


