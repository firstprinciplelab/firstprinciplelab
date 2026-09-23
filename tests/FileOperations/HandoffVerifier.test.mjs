import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import TarGzipBuilder from '../../app/Files/Handoff/TarGzipBuilder.js';
import TarGzipVerifier from '../../app/Files/Handoff/TarGzipVerifier.js';
import { canonicalJson, sha256 } from '../../app/Files/Support/canonical.js';

class Collector extends Writable {
  constructor(){ super(); this.chunks=[]; }
  _write(chunk,_encoding,callback){ this.chunks.push(Buffer.from(chunk)); callback(); }
  buffer(){ return Buffer.concat(this.chunks); }
}

test('handoff verifier checks TAR headers, manifest fingerprint, sizes, and digests', async () => {
  const bytes = Buffer.from('verified deliverable');
  const manifest = { schema: 'fpl.studio-handoff-manifest.v1', files: [{ assetId: 'asset-1', filename: 'deliverable.txt', bytes: bytes.length, sha256: sha256(bytes) }] };
  const manifestJson = canonicalJson(manifest);
  const destination = new Collector();
  await new TarGzipBuilder().build([
    { name: 'manifest.json', size: Buffer.byteLength(manifestJson), openStream: async () => Readable.from(Buffer.from(manifestJson)) },
    { name: 'files/asset-1/deliverable.txt', size: bytes.length, openStream: async () => Readable.from(bytes) },
  ], destination);
  const result = await new TarGzipVerifier().verify(Readable.from(destination.buffer()), { expectedManifestFingerprint: sha256(manifest) });
  assert.equal(result.status, 'PASS');
  assert.equal(result.entries.length, 2);
});

test('handoff verifier rejects a wrong manifest authority', async () => {
  const manifestJson = canonicalJson({ schema: 'fpl.studio-handoff-manifest.v1', files: [] });
  const destination = new Collector();
  await new TarGzipBuilder().build([{ name: 'manifest.json', size: Buffer.byteLength(manifestJson), openStream: async () => Readable.from(Buffer.from(manifestJson)) }], destination);
  await assert.rejects(new TarGzipVerifier().verify(Readable.from(destination.buffer()), { expectedManifestFingerprint: '0'.repeat(64) }));
});
