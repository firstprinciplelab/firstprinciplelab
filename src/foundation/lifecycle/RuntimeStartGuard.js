'use strict';

import net from 'node:net';
import dgram from 'node:dgram';
import inspector from 'node:inspector';
import { assertTransportStartAllowed, currentInvocationContext } from './InvocationContext.js';

const GUARD = Symbol.for('rawnode.foundation.runtime-start-guard');

function describeNetListen(args) {
  const first = args[0];
  if (first && typeof first === 'object') {
    return { host: first.host || null, port: first.port ?? null, path: first.path || null };
  }
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first };
  return { port: first ?? null, host: typeof args[1] === 'string' ? args[1] : null };
}

function describeDgramBind(args) {
  const first = args[0];
  if (first && typeof first === 'object') {
    return { address: first.address || null, port: first.port ?? null };
  }
  return { port: first ?? null, address: typeof args[1] === 'string' ? args[1] : null };
}

function wrap(target, key, operation, describe) {
  if (!target || typeof target[key] !== 'function') return null;
  const original = target[key];
  const guarded = function rawNodeRuntimeStartGuard(...args) {
    const context = currentInvocationContext();
    if (context?.kind === 'console') {
      assertTransportStartAllowed(null, operation, {
        primitive: true,
        automatic: false,
        ...(describe?.(args) || {}),
      });
    }
    return Reflect.apply(original, this, args);
  };
  Object.defineProperty(guarded, 'name', { configurable: true, value: original.name || key });
  target[key] = guarded;
  return { target, key, original };
}

export function installRuntimeStartGuard() {
  const installed = globalThis[GUARD];
  if (installed?.installed) return installed;

  const patches = [];
  const netPatch = wrap(net.Server?.prototype, 'listen', 'net.server.listen', describeNetListen);
  if (netPatch) patches.push(netPatch);
  const udpPatch = wrap(dgram.Socket?.prototype, 'bind', 'dgram.socket.bind', describeDgramBind);
  if (udpPatch) patches.push(udpPatch);
  const inspectorPatch = wrap(inspector, 'open', 'inspector.open', (args) => ({
    port: args[0] ?? null,
    host: args[1] ?? null,
  }));
  if (inspectorPatch) patches.push(inspectorPatch);

  const state = Object.freeze({ installed: true, patches });
  try {
    Object.defineProperty(globalThis, GUARD, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: state,
    });
  } catch {}
  return state;
}

export function runtimeStartGuardSnapshot() {
  const state = globalThis[GUARD];
  return Object.freeze({
    installed: state?.installed === true,
    primitives: (state?.patches || []).map((patch) => `${patch.target?.constructor?.name || 'object'}.${patch.key}`),
  });
}

export default installRuntimeStartGuard;
