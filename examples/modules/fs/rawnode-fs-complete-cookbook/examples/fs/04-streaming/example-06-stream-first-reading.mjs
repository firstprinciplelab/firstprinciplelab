import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BaseDriver, createRNFS } from '#fs';
import { failingWritable, generatedReadable, slowWritable } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

class FailingReadDriver extends BaseDriver {
  constructor() { super({ name: 'failing-read', capabilities: ['read', 'stat', 'exists'] }); }
  async read() {
    let sent = false;
    return new Readable({
      read() {
        if (!sent) { sent = true; this.push(Buffer.from('partial')); }
        else this.destroy(Object.assign(new Error('Injected source failure.'), { code: 'EXAMPLE_SOURCE_FAILURE' }));
      },
    });
  }
  async stat() { return { type: 'file', size: 7 }; }
  async exists() { return true; }
}

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ audit: { enabled: false }, mounts: {
      local: { driver: 'local', root },
      failure: { driver: 'memory', scheme: 'failure', instance: new FailingReadDriver() },
    } });
    try {
      await fs.write('local://local/large.bin', generatedReadable(512 * 1024, 16 * 1024), { contentLength: 512 * 1024 });
      const destination = slowWritable({ delayMs: 1, highWaterMark: 1024 });
      await pipeline(await fs.read('local://local/large.bin'), destination);
      assert.equal(destination.value().length, 512 * 1024);

      const controller = new AbortController();
      const cancelledDestination = slowWritable({ delayMs: 3, highWaterMark: 512 });
      setTimeout(() => controller.abort(Object.assign(new Error('Caller cancelled transfer.'), { code: 'EXAMPLE_ABORT' })), 5);
      await assert.rejects(async () => {
        const source = await fs.read('local://local/large.bin', { signal: controller.signal });
        await pipeline(source, cancelledDestination, { signal: controller.signal });
      }, /cancel|abort/i);

      await assert.rejects(pipeline(await fs.read('failure://failure/object'), slowWritable()), (error) => error.code === 'EXAMPLE_SOURCE_FAILURE');
      await assert.rejects(pipeline(await fs.read('local://local/large.bin'), failingWritable()), (error) => error.code === 'EXAMPLE_DESTINATION_FAILURE');
      return { ok: true, bytes: destination.value().length, backpressure: 'pipeline-managed', cancellation: 'AbortSignal' };
    } finally { await fs.close({ abortActive: true }); }
  }, 'rnfs-streaming-');
}

await runMain(import.meta.url, run);
