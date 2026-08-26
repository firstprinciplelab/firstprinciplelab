import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRNFS } from '#fs';
import { asyncChunks } from '#cookbook/streams.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory', maxTotalBytes: '1mb' } } });
  try {
    const inputs = [
      ['string.txt', 'string'],
      ['buffer.txt', Buffer.from('buffer')],
      ['uint8.txt', new Uint8Array(Buffer.from('uint8'))],
      ['readable.txt', Readable.from(['read', 'able'])],
      ['async.txt', asyncChunks(['async', '-', 'iterable'])],
    ];
    for (const [name, input] of inputs) await fs.write(`memory://memory/${name}`, input);
    const source = await fs.read('memory://memory/string.txt');
    await fs.write('memory://memory/copied-from-read-stream.txt', source);
    const expected = {
      'string.txt': 'string', 'buffer.txt': 'buffer', 'uint8.txt': 'uint8',
      'readable.txt': 'readable', 'async.txt': 'async-iterable', 'copied-from-read-stream.txt': 'string',
    };
    for (const [name, text] of Object.entries(expected)) assert.equal(await fs.getText(`memory://memory/${name}`, { maxBytes: 64 }), text);
    return { ok: true, inputs: Object.keys(expected), streamingInputs: ['Readable', 'AsyncIterable', 'RNFS read stream'] };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
