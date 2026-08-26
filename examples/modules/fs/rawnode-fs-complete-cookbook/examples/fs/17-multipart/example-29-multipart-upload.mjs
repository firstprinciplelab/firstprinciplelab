import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRNFS } from '#fs';
import { MultipartMemoryDriver } from '#cookbook/multipart-memory-driver.mjs';
import { runMain } from '#cookbook/main.mjs';

async function mapBounded(values, concurrency, fn) {
  const output = new Array(values.length); let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) { const index = cursor++; output[index] = await fn(values[index], index); }
  }));
  return output;
}

export async function run() {
  const driver = new MultipartMemoryDriver({ maxTotalBytes:'1mb' });
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ multipart:{ driver:'memory', scheme:'memory', instance:driver } } });
  try {
    const uri = 'memory://multipart/video.bin';
    const session = await fs.createMultipart(uri, { contentType:'application/octet-stream' }, { authContext:{ userId:'u1' } });
    const parts = await mapBounded(['AAA','BBB','CCC'], 2, async (value, index) => fs.uploadPart(uri, {
      uploadId:session.uploadId, partNumber:index + 1, stream:Readable.from([value]), contentLength:value.length,
    }, {}, { authContext:{ userId:'u1' } }));
    assert.equal(parts.length, 3);
    const completed = await fs.completeMultipart(uri, { uploadId:session.uploadId, parts }, { contentType:'application/octet-stream' }, { authContext:{ userId:'u1' } });
    assert.equal(await fs.getText(uri, { maxBytes:32 }), 'AAABBBCCC');
    const abortedSession = await fs.createMultipart('memory://multipart/abort.bin');
    const aborted = await fs.abortMultipart('memory://multipart/abort.bin', { uploadId:abortedSession.uploadId });
    assert.equal(aborted.aborted, true);
    const stale = await fs.createMultipart('memory://multipart/stale.bin');
    driver.sessions.get(stale.uploadId).createdAt = Date.now() - 120_000;
    assert.equal(driver.staleSessions(60_000).length, 1);
    return { ok:true, uploadId:session.uploadId, partCount:parts.length, etags:parts.map((part) => part.etag), completed, applicationExtension:'MultipartMemoryDriver is a first-party cookbook testing extension, not RNFS Core.' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
