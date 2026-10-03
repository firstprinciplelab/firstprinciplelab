'use strict';

export class HttpSdkCompiler {
  compile(manifest = {}, options = {}) {
    const className = options.className || 'RawNodeHttpClient';
    const methods = (manifest.routes || []).map((route) => methodFor(route)).join('\n\n');
    return `'use strict';\n\nexport class ${className} {\n  constructor(router) { if (!router) throw new TypeError('A ClientHttpRouter is required.'); this.router = router; }\n\n${indent(methods, 2)}\n}\n\nexport default ${className};\n`;
  }
}

function methodFor(route) {
  const name = String(route.name || 'request').replace(/[^A-Za-z0-9_$]+/gu, '_').replace(/^([^A-Za-z_$])/u, '_$1');
  const params = [...String(route.path || '').matchAll(/:([A-Za-z0-9_]+)/gu)].map((match) => match[1]);
  const args = [...params, 'payload = {}', 'options = {}'].join(', ');
  const paramsObject = params.length ? `{ ${params.join(', ')} }` : '{}';
  return `async ${name}(${args}) {\n  let operation = this.router.route(${JSON.stringify(route.name)}, ${paramsObject});\n  if (options.signal) operation = operation.signal(options.signal);\n  if (options.timeoutMs) operation = operation.timeout(options.timeoutMs);\n  if (options.idempotencyKey) operation = operation.idempotencyKey(options.idempotencyKey);\n  return await operation.request(payload, options);\n}`;
}
function indent(value, spaces) { const prefix=' '.repeat(spaces); return String(value).split('\n').map((line)=>prefix+line).join('\n'); }
export default HttpSdkCompiler;
