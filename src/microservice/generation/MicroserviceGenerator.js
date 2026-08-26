'use strict';

import path from 'node:path';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { normalizeIdentifier } from '../support/safe.js';

export class MicroserviceGenerator {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); }
  async service(name, options = {}) {
    const className = classIdentifier(name, 'Service');
    const serviceName = kebab(name);
    const file = within(this.root, options.path || `app/Microservices/${className}.js`);
    return await this.write(file, serviceTemplate(className, serviceName), options);
  }
  async contract(name, options = {}) {
    const className = classIdentifier(name, 'Contract');
    const serviceName = kebab(options.service || name);
    const file = within(this.root, options.path || `app/Microservices/Contracts/${className}.js`);
    return await this.write(file, contractTemplate(className, serviceName), options);
  }
  async workflow(name, options = {}) {
    const className = classIdentifier(name, 'Workflow');
    const workflowName = kebab(name);
    const file = within(this.root, options.path || `app/Microservices/Workflows/${className}.js`);
    return await this.write(file, workflowTemplate(className, workflowName), options);
  }
  async register(options = {}) {
    const file = within(this.root, options.path || 'app/Microservices/register.js');
    return await this.write(file, registerTemplate(), options);
  }
  async write(file, content, options = {}) {
    await mkdir(path.dirname(file), { recursive: true });
    if (options.force !== true && await exists(file)) return { ok: false, state: 'exists', file: relative(this.root, file) };
    await writeFile(file, content, { mode: 0o644 });
    return { ok: true, state: 'created', file: relative(this.root, file) };
  }
}
function classIdentifier(value, suffix) { const words = String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^a-zA-Z0-9]+/).filter(Boolean); let name = words.map((word) => word[0].toUpperCase() + word.slice(1)).join(''); if (!name) throw new TypeError('A scaffold name is required.'); if (!name.endsWith(suffix)) name += suffix; if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new TypeError('The generated class name is invalid.'); return name; }
function kebab(value) { return normalizeIdentifier(String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^a-zA-Z0-9._:-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase(), 'Service name'); }
function within(root, candidate) { const absolute = path.isAbsolute(candidate) ? path.resolve(candidate) : path.resolve(root, candidate); const relativePath = path.relative(root, absolute); if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) throw new Error('Generated path resolves outside the application root.'); return absolute; }
function relative(root, file) { return path.relative(root, file).split(path.sep).join('/'); }
async function exists(file) { try { await access(file); return true; } catch { return false; } }
function serviceTemplate(className, serviceName) { return `'use strict';\n\nimport { defineService } from '#microservice/contracts';\n\nexport const definition = defineService('${serviceName}', {\n  version: '1.0.0',\n  description: '${serviceName} domain service.',\n  operations: {\n    health: { kind: 'query', idempotent: true, transports: ['local', 'tcp', 'http'] },\n  },\n});\n\nexport class ${className} {\n  async health(_payload, context) {\n    return { ok: true, service: context.service.name, at: Date.now() };\n  }\n}\n\nexport default { definition, handlers: new ${className}() };\n`; }
function contractTemplate(className, serviceName) { return `'use strict';\n\nimport { defineService } from '#microservice/contracts';\n\nexport class ${className} {\n  static definition = defineService('${serviceName}', {\n    version: '1.0.0',\n    operations: {\n      execute: {\n        kind: 'command',\n        idempotent: true,\n        idempotency: { required: true },\n        transports: ['local', 'tcp', 'http'],\n        input: { /* RawNode Validator schema */ },\n        output: { /* RawNode Validator schema */ },\n      },\n    },\n  });\n}\n\nexport default ${className}.definition;\n`; }
function workflowTemplate(className, workflowName) { return `'use strict';\n\nimport { defineSaga } from '#microservice/workflows';\n\nexport const ${className} = defineSaga('${workflowName}', {\n  version: '1.0.0',\n  steps: [\n    {\n      name: 'execute',\n      retries: 2,\n      async execute(input, { client }) {\n        return await client('service-name').commandName(input, { idempotencyKey: input.idempotencyKey });\n      },\n      async compensate(result, input, { client }) {\n        await client('service-name').compensate({ result, input }, { idempotencyKey: 'compensate:' + input.idempotencyKey });\n      },\n    },\n  ],\n});\n\nexport default ${className};\n`; }
function registerTemplate() { return `'use strict';\n\n// This module is loaded during the side-effect-free microservice prepare phase.\nexport default async function registerMicroservices(fabric) {\n  // fabric.registerService(definition, handlers);\n  // fabric.registerSaga(workflow);\n}\n`; }
export default MicroserviceGenerator;
