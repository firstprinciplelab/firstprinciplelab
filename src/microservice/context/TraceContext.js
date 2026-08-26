'use strict';

import { randomBytes } from 'node:crypto';

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

export function createTraceContext(parent = null, options = {}) {
  const parsed = typeof parent === 'string' ? parseTraceparent(parent) : parent;
  const traceId = parsed?.traceId || randomBytes(16).toString('hex');
  const parentSpanId = parsed?.spanId || null;
  const spanId = randomBytes(8).toString('hex');
  const sampled = options.sampled ?? parsed?.sampled ?? true;
  const flags = sampled ? '01' : '00';
  return Object.freeze({ traceId, spanId, parentSpanId, sampled, traceparent: `00-${traceId}-${spanId}-${flags}`, tracestate: options.tracestate || parsed?.tracestate || null, baggage: options.baggage || parsed?.baggage || null });
}

export function parseTraceparent(value) {
  const match = TRACEPARENT.exec(String(value || '').trim());
  if (!match || /^0+$/.test(match[1]) || /^0+$/.test(match[2])) return null;
  return Object.freeze({ traceId: match[1].toLowerCase(), spanId: match[2].toLowerCase(), sampled: (parseInt(match[3], 16) & 1) === 1, traceparent: match[0].toLowerCase() });
}

export default createTraceContext;
