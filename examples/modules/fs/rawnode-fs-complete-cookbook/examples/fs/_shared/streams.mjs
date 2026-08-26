import { Readable, Writable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function collect(stream, maxBytes = 1024 * 1024, signal = null) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('collect() requires a positive integer maxBytes.');
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error('Collection aborted.');
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) throw Object.assign(new Error(`Stream exceeded ${maxBytes} bytes.`), { code: 'EXAMPLE_STREAM_LIMIT' });
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, total);
}

export function generatedReadable(totalBytes, chunkBytes = 64 * 1024, options = {}) {
  let emitted = 0;
  const fill = Number(options.fill ?? 97) & 0xff;
  return Readable.from((async function* generate() {
    while (emitted < totalBytes) {
      if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : new Error('Generation aborted.');
      const size = Math.min(chunkBytes, totalBytes - emitted);
      emitted += size;
      options.onProgress?.({ emitted, totalBytes });
      yield Buffer.alloc(size, fill);
      if (options.yieldEvery !== false) await new Promise((resolve) => setImmediate(resolve));
    }
  })());
}

export function slowWritable(options = {}) {
  const chunks = [];
  const delayMs = Math.max(0, Number(options.delayMs || 2));
  const writable = new Writable({
    highWaterMark: Math.max(1, Number(options.highWaterMark || 1024)),
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      setTimeout(callback, delayMs);
    },
  });
  writable.value = () => Buffer.concat(chunks);
  return writable;
}

export function failingWritable(message = 'Injected destination failure.') {
  let calls = 0;
  return new Writable({
    write(_chunk, _encoding, callback) {
      calls++;
      callback(calls >= 1 ? Object.assign(new Error(message), { code: 'EXAMPLE_DESTINATION_FAILURE' }) : null);
    },
  });
}

export function progressTransform(onProgress) {
  let bytes = 0;
  return new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      onProgress?.({ bytes });
      callback(null, chunk);
    },
  });
}

export async function pipe(source, destination, options = {}) {
  await pipeline(source, destination, options.signal ? { signal: options.signal } : undefined);
  return destination;
}

export async function* asyncChunks(values) {
  for (const value of values) {
    await new Promise((resolve) => setImmediate(resolve));
    yield Buffer.from(value);
  }
}
