'use strict';

export function accessLog(options = {}) {
  const logger = normalizeLogger(options.logger || console);
  const sample = typeof options.sample === 'function' ? options.sample : null;
  const sampleRate = normalizeRate(options.sampleRate ?? 1);
  const slowMs = Math.max(0, Number(options.slowMs || 0));
  const includeQuery = options.includeQuery === true;
  const skip = compileSkip(options.skip);
  const onRecord = typeof options.onRecord === 'function' ? options.onRecord : null;

  return function accessLogMiddleware(req, res, next) {
    const started = process.hrtime.bigint();
    const socketBytes = Number(res?.socket?.bytesWritten || 0);
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      const rawPath = req.originalUrl || req.url || '/';
      const path = includeQuery ? rawPath : rawPath.split('?', 1)[0];
      const record = {
        event: 'http.request',
        timestamp: new Date().toISOString(),
        requestId: req.id || null,
        traceId: req.context?.traceId || null,
        method: req.method,
        path,
        route: req.routeName || req.route?.path || null,
        statusCode: Number(res.statusCode || 0),
        durationMs,
        bytesWritten: resolveBytesWritten(res, socketBytes),
        aborted: !res.writableFinished,
        timeout: req.context?.signal?.reason?.code === 'HTTP_REQUEST_TIMEOUT',
        ip: req.ip || req.socket?.remoteAddress || null,
        protocol: req.protocol || (req.socket?.encrypted ? 'https' : 'http'),
        userAgent: options.userAgent === false ? undefined : req.headers?.['user-agent'] || null,
      };

      if (skip?.(record, req, res)) return;
      if (sampleRate < 1 && Math.random() >= sampleRate) return;
      if (sample && !sample(record, req, res)) return;
      if (onRecord) {
        try { onRecord(record, req, res); } catch {}
      }
      const method = slowMs > 0 && durationMs >= slowMs ? logger.warn : logger.info;
      method(record);
    };

    res.once('finish', finish);
    res.once('close', finish);
    return next();
  };
}

function resolveBytesWritten(res, initialSocketBytes) {
  const tracked = Number(res?._rawnodeBytesWritten);
  if (Number.isFinite(tracked) && tracked >= 0) return tracked;
  const contentLength = Number(res?.getHeader?.('Content-Length'));
  if (Number.isFinite(contentLength) && contentLength >= 0) return contentLength;
  const socketDelta = Number(res?.socket?.bytesWritten || 0) - initialSocketBytes;
  return Number.isFinite(socketDelta) && socketDelta >= 0 ? socketDelta : null;
}

function compileSkip(value) {
  if (typeof value === 'function') return value;
  if (value == null || value === false) return null;
  const paths = new Set((Array.isArray(value) ? value : [value]).map(String));
  return (record) => paths.has(record.path);
}

function normalizeRate(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(1, Math.max(0, number));
}

function normalizeLogger(logger) {
  const fallback = () => {};
  return {
    info: typeof logger?.info === 'function'
      ? logger.info.bind(logger)
      : (typeof logger?.log === 'function' ? logger.log.bind(logger) : fallback),
    warn: typeof logger?.warn === 'function'
      ? logger.warn.bind(logger)
      : (typeof logger?.log === 'function' ? logger.log.bind(logger) : fallback),
  };
}
