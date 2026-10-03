'use strict';

import { deepFreeze } from '../support/index.js';

export class HttpParityCompiler {
  compile(serverGraph = {}, clientGraph = {}, options = {}) {
    const server = new Map((serverGraph.routes || []).filter((route) => route.name).map((route) => [route.name, route]));
    const client = new Map((clientGraph.routes || []).filter((route) => route.name).map((route) => [route.name, route]));
    const issues = [];
    for (const [name, route] of client) {
      const peer = server.get(name);
      if (!peer) { issues.push(issue('HTTP_CLIENT_ROUTE_WITHOUT_SERVER', 'error', name, 'Client route has no matching server route.')); continue; }
      compare(issues, name, 'method', peer.method, route.method, 'HTTP_METHOD_MISMATCH');
      compare(issues, name, 'path', peer.path, route.path, 'HTTP_PATH_MISMATCH');
      compare(issues, name, 'contractVersion', peer.contractVersion, route.metadata?.contractVersion, 'HTTP_VERSION_MISMATCH');
      const serverTimeout = Number(peer.timeoutMs || peer.request?.timeoutMs || 0);
      const clientTimeout = Number(route.timeoutMs || 0);
      if (serverTimeout && clientTimeout && clientTimeout < serverTimeout) issues.push(issue('HTTP_CLIENT_TIMEOUT_TOO_SHORT', 'warning', name, `Client timeout [${clientTimeout}] is shorter than server deadline [${serverTimeout}].`));
      const serverRequest = Number(peer.request?.maxBytes || 0);
      if (serverRequest && Number(route.maxPayloadBytes || 0) > serverRequest) issues.push(issue('HTTP_REQUEST_LIMIT_MISMATCH', 'error', name, 'Client request limit exceeds the server request limit.'));
      const serverResponse = Number(peer.response?.maxBytes || 0);
      if (serverResponse && Number(route.maxResponseBytes || 0) !== serverResponse) issues.push(issue('HTTP_RESPONSE_LIMIT_MISMATCH', 'warning', name, 'Client and server response limits differ.'));
      if (peer.idempotency?.required && !route.idempotency?.required) issues.push(issue('HTTP_IDEMPOTENCY_MISMATCH', 'error', name, 'Server requires idempotency but the client contract does not.'));
    }
    if (options.requireClientParity !== false) {
      for (const [name, route] of server) {
        if (route.contractId && !client.has(name)) issues.push(issue('HTTP_SERVER_ROUTE_WITHOUT_CLIENT', 'warning', name, 'Contract endpoint has no matching client route.'));
      }
    }
    const errors = issues.filter((entry) => entry.severity === 'error').length;
    return deepFreeze({ ok: errors === 0, errors, warnings: issues.length - errors, issues: Object.freeze(issues), serverRoutes: server.size, clientRoutes: client.size });
  }
}

function compare(issues, route, field, left, right, code) { if ((left ?? null) !== (right ?? null)) issues.push(issue(code, 'error', route, `${field} differs between server and client.`)); }
function issue(code, severity, route, message) { return Object.freeze({ code, severity, route, message }); }
export default HttpParityCompiler;
