'use strict';
import http from "http";
import https from "https";
import * as __ns_timers_promises from "timers/promises";
import { URL } from "url";

// moved import for http// moved import for https// moved import for { URL }const delayMs = __ns_timers_promises.setTimeout;

function parseSSEChunk(state, chunk, hooks) {
  const str = chunk.toString('utf8');
  const lines = str.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length === 0) {
      if (state.data.length > 0) {
        const evt = {
          id: state.id,
          event: state.event || 'message',
          data: state.data.join('\n')
        };
        state.event = '';
        state.data = [];
        if (hooks && typeof hooks.onSSEEvent === 'function') {
          hooks.onSSEEvent(evt);
        }
        if (typeof state.handlers.onMessage === 'function') {
          try { state.handlers.onMessage(evt); } catch (e) {}
        }
      }
      continue;
    }
    if (line.startsWith(':')) continue;
    const idx = line.indexOf(':');
    const field = idx === -1 ? line : line.slice(0, idx);
    let value = idx === -1 ? '' : line.slice(idx + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') state.event = value;
    else if (field === 'data') state.data.push(value);
    else if (field === 'id') state.id = value;
    else if (field === 'retry') {
      const n = parseInt(value, 10);
      if (Number.isFinite(n) && n >= 0) state.retry = n;
    }
  }
}

async function fetchSSE(urlStr, handlers, opts) {
  const o = opts || {};
  const u = new URL(urlStr);
  const isHttps = u.protocol === 'https:';
  const mod = isHttps ? https : http;
  let retryDelay = typeof o.baseDelayMs === 'number' && o.baseDelayMs > 0 ? o.baseDelayMs : 1000;
  const maxDelay = typeof o.maxDelayMs === 'number' && o.maxDelayMs > 0 ? o.maxDelayMs : 30000;
  const jitter = o.jitter === false ? false : true;
  const maxRetries = typeof o.maxRetries === 'number' && o.maxRetries >= 0 ? o.maxRetries : 10;
  const hooks = o.hooks || null;
  const abortSignal = o.signal || null;

  let attempts = 0;
  let lastEventId = typeof o.lastEventId === 'string' ? o.lastEventId : '';

  while (true) {
    if (abortSignal && abortSignal.aborted === true) return { aborted: true, attempts: attempts };
    attempts += 1;

    const headers = Object.assign({}, o.headers || {});
    headers['accept'] = 'text/event-stream';
    headers['cache-control'] = 'no-cache';
    if (lastEventId.length > 0) headers['last-event-id'] = lastEventId;

    const req = mod.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + (u.search || ''),
      method: 'GET',
      headers: headers,
      agent: o.agent || undefined,
      timeout: o.bodyTimeout || 0
    });

    let closed = false;

    const state = { event: '', data: [], id: '', retry: retryDelay, handlers: handlers };

    const earlyClose = function (err) {
      if (closed === true) return;
      closed = true;
      try { req.destroy(err); } catch (e) {}
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', function onAbort() {
        earlyClose(new Error('aborted'));
      }, { once: true });
    }

    const res = await new Promise(function (resolve, reject) {
      req.once('response', resolve);
      req.once('error', reject);
      req.end();
    }).catch(function (err) { return { __err: err }; });

    if (res && res.__err) {
      // network error -> retry
    } else if (res && (res.statusCode === 200)) {
      if (typeof handlers.onOpen === 'function') {
        try { handlers.onOpen(); } catch (e) {}
      }
      res.on('data', function (chunk) {
        parseSSEChunk(state, chunk, hooks);
        if (state.id && state.id.length > 0) lastEventId = state.id;
      });
      const endPromise = new Promise(function (resolve) {
        res.on('end', resolve);
        res.on('close', resolve);
        res.on('error', resolve);
      });
      await endPromise;
      // server ended -> reconnect
    } else {
      // non-200 -> treat as retryable
    }

    if (attempts >= maxRetries) {
      if (typeof handlers.onRetry === 'function') {
        try { handlers.onRetry(attempts, -1); } catch (e) {}
      }
      return { attempts: attempts, closed: true };
    }

    // backoff with full jitter
    let next = Math.min(state.retry || retryDelay, maxDelay);
    if (jitter === true) {
      next = Math.floor((next / 2) + Math.random() * (next / 2));
    }
    if (typeof handlers.onRetry === 'function') {
      try { handlers.onRetry(attempts, next); } catch (e) {}
    }
    await delayMs(next);
    retryDelay = Math.min((retryDelay * 2), maxDelay);
  }
}

export default { fetchSSE };
export  { fetchSSE };


