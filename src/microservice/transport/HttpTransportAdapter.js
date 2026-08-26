'use strict';

import http from 'node:http';
import https from 'node:https';
import TransportAdapter from './TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
import { TransportError } from '../errors/MicroserviceError.js';

export class HttpTransportAdapter extends TransportAdapter {
  constructor(options = {}) {
    super('http', options);
    this.path = options.path || '/_rawnode/microservice/:service/:operation';
    this.maxResponseBytes = Math.max(
      1,
      Number(options.maxResponseBytes ?? 16 * 1024 * 1024),
    );
    this.httpAgent = options.httpAgent || new http.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets: Number(options.maxSockets ?? 1_024),
      scheduling: 'lifo',
    });
    this.httpsAgent = options.httpsAgent || new https.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets: Number(options.maxSockets ?? 1_024),
      scheduling: 'lifo',
    });
  }

  async call(instance, envelope, options = {}) {
    const endpoint = instance.endpoint('http');
    const url = endpointUrl(endpoint, envelope, this.path);
    const body = Buffer.from(JSON.stringify(envelope));
    const transport = url.protocol === 'https:' ? https : http;
    const agent = url.protocol === 'https:' ? this.httpsAgent : this.httpAgent;
    const maxResponseBytes = Math.max(
      1,
      Number(options.maxResponseBytes ?? this.maxResponseBytes),
    );
    const started = performance.now();

    this.stats.calls++;
    this.stats.bytesOut += body.length;

    return await new Promise((resolve, reject) => {
      let settled = false;
      let delivery = DeliveryState.NOT_ADMITTED;
      let responseBytes = 0;
      let bytesAccounted = false;
      const chunks = [];

      const accountResponseBytes = () => {
        if (bytesAccounted) return;
        bytesAccounted = true;
        this.stats.bytesIn += responseBytes;
      };

      const fail = (error) => {
        if (settled) return false;
        settled = true;
        accountResponseBytes();
        this.stats.failures++;
        reject(error);
        return true;
      };

      const succeed = (result) => {
        if (settled) return false;
        settled = true;
        accountResponseBytes();
        this.stats.successes++;
        resolve(result);
        return true;
      };

      const transportError = (message, cause, input = {}) => new TransportError(
        message,
        {
          cause,
          endpoint: instance.instanceId,
          service: envelope.service,
          operation: envelope.operation,
          ...input,
        },
      );

      const request = transport.request(
        url,
        {
          method: 'POST',
          agent,
          signal: options.signal,
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'content-length': String(body.length),
            'x-rawnode-request-id': envelope.requestId,
            'x-rawnode-correlation-id': envelope.correlationId,
            traceparent: envelope.traceparent,
            ...(endpoint.headers || {}),
            ...(options.headers || {}),
          },
        },
        (response) => {
          delivery = DeliveryState.POSSIBLY_EXECUTED;

          const abortResponse = (error) => {
            fail(error);
            // Keep the response error listener attached while destroying the
            // stream. The settle guard absorbs the resulting duplicate event.
            if (!response.destroyed) response.destroy(error);
          };

          const declaredLength = Number(response.headers['content-length']);
          if (
            Number.isFinite(declaredLength) &&
            declaredLength > maxResponseBytes
          ) {
            abortResponse(transportError(
              'Microservice HTTP response exceeds the configured byte limit.',
              null,
              {
                code: 'MICROSERVICE_RESPONSE_TOO_LARGE',
                status: 502,
                retryable: false,
                delivery: DeliveryState.OUTCOME_UNKNOWN,
                details: {
                  declaredBytes: declaredLength,
                  maximum: maxResponseBytes,
                },
              },
            ));
            return;
          }

          response.on('data', (chunk) => {
            if (settled) return;
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            responseBytes += buffer.length;
            if (responseBytes > maxResponseBytes) {
              abortResponse(transportError(
                'Microservice HTTP response exceeds the configured byte limit.',
                null,
                {
                  code: 'MICROSERVICE_RESPONSE_TOO_LARGE',
                  status: 502,
                  retryable: false,
                  delivery: DeliveryState.OUTCOME_UNKNOWN,
                  details: {
                    responseBytes,
                    maximum: maxResponseBytes,
                  },
                },
              ));
              return;
            }
            chunks.push(buffer);
          });

          response.once('aborted', () => {
            fail(transportError(
              'Microservice HTTP response was aborted before completion.',
              null,
              {
                code: 'MICROSERVICE_HTTP_RESPONSE_ABORTED',
                retryable: true,
                delivery: DeliveryState.OUTCOME_UNKNOWN,
              },
            ));
          });

          response.once('error', (cause) => {
            fail(transportError(
              cause?.message || 'Microservice HTTP response stream failed.',
              cause,
              {
                code: cause?.code || 'MICROSERVICE_HTTP_RESPONSE_ERROR',
                retryable: true,
                delivery: DeliveryState.OUTCOME_UNKNOWN,
              },
            ));
          });

          response.once('end', () => {
            if (settled) return;

            let payload = null;
            try {
              payload = chunks.length
                ? JSON.parse(Buffer.concat(chunks, responseBytes).toString('utf8'))
                : null;
            } catch (cause) {
              fail(transportError(
                'Microservice HTTP response is not valid JSON.',
                cause,
                {
                  code: 'MICROSERVICE_HTTP_RESPONSE_INVALID',
                  retryable: true,
                  delivery: DeliveryState.OUTCOME_UNKNOWN,
                },
              ));
              return;
            }

            const durationMs = performance.now() - started;
            if ((response.statusCode || 500) >= 400 || payload?.ok === false) {
              fail(transportError(
                payload?.error?.message ||
                  `Microservice HTTP call failed with status ${response.statusCode}.`,
                null,
                {
                  status: response.statusCode,
                  code: payload?.error?.code || 'MICROSERVICE_HTTP_ERROR',
                  retryable:
                    payload?.error?.retryable === true ||
                    Number(response.statusCode || 500) >= 500,
                  delivery:
                    payload?.delivery || DeliveryState.SERVER_REJECTED,
                  details: payload?.error?.details,
                },
              ));
              return;
            }

            succeed(operationResult({
              ok: true,
              delivery: payload?.delivery || DeliveryState.ACKNOWLEDGED,
              value: payload?.value ?? payload,
              endpoint: instance.instanceId,
              transport: 'http',
              durationMs,
              metadata: {
                status: response.statusCode,
                headers: response.headers,
              },
            }));
          });
        },
      );

      request.once('socket', () => {
        if (!settled) delivery = DeliveryState.QUEUED;
      });
      request.once('finish', () => {
        if (!settled) delivery = DeliveryState.WRITTEN;
      });
      request.once('error', (cause) => {
        const uncertain =
          delivery === DeliveryState.WRITTEN ||
          delivery === DeliveryState.POSSIBLY_EXECUTED;
        fail(transportError(
          cause?.message || 'Microservice HTTP transport failed.',
          cause,
          {
            code: cause?.code || 'MICROSERVICE_HTTP_TRANSPORT_ERROR',
            retryable: true,
            delivery: uncertain ? DeliveryState.OUTCOME_UNKNOWN : delivery,
          },
        ));
      });

      request.end(body);
    });
  }

  async close() {
    this.closed = true;
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }
}

function endpointUrl(endpoint, envelope, template) {
  const base = endpoint.url ||
    `${endpoint.secure ? 'https' : 'http'}://${endpoint.host || '127.0.0.1'}:${endpoint.port || 80}`;
  const path = String(endpoint.path || template)
    .replace(':service', encodeURIComponent(envelope.service))
    .replace(':operation', encodeURIComponent(envelope.operation));
  return new URL(path, base.endsWith('/') ? base : `${base}/`);
}

export default HttpTransportAdapter;
