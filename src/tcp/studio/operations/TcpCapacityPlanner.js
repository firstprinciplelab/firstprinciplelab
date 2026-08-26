'use strict';

function bounded(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0
    ? number
    : fallback;
}

export class TcpCapacityPlanner {
  plan(settings = {}) {
    const server = settings.server || {};
    const flow = settings.flow || {};

    const maxConnections = bounded(
      settings.maxConnections
      ?? server.maxConnections,
      0,
    );

    const queueBytesPerSocket = bounded(
      settings.maxQueueBytesPerSocket
      ?? settings.maxQueueBytes
      ?? flow.maxQueueBytesPerSocket
      ?? flow.maxQueueBytes,
      0,
    );

    const ingressBytesPerSocket = bounded(
      settings.maxIngressBytesPerSocket
      ?? flow.maxIngressBytesPerSocket,
      0,
    );

    const globalBufferedBytes = bounded(
      settings.maxGlobalBufferedBytes
      ?? flow.maxGlobalBufferedBytes,
      0,
    );

    const theoreticalBufferedBytes =
      maxConnections && queueBytesPerSocket
        ? maxConnections * queueBytesPerSocket
        : null;

    const theoreticalIngressBytes =
      maxConnections && ingressBytesPerSocket
        ? maxConnections * ingressBytesPerSocket
        : null;

    return {
      maxConnections,
      connections: maxConnections,
      queueBytesPerSocket,
      ingressBytesPerSocket,
      theoreticalBufferedBytes,
      theoreticalIngressBytes,
      maximumBufferedBytes:
        globalBufferedBytes
        || theoreticalBufferedBytes
        || 0,
      globalBufferedBytes,
      warnings: globalBufferedBytes === 0
        ? [{
            code: 'TCP_GLOBAL_BUFFER_UNBOUNDED',
            severity: 'warning',
            message: 'Global TCP buffered bytes are not bounded.',
          }]
        : [],
    };
  }
}

export default TcpCapacityPlanner;
