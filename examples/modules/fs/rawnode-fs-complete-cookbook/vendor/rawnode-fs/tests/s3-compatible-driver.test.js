'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  MinioDriver,
  resolveS3CompatibleProvider,
} from '../src/fs/drivers/index.js';

const credentials = { accessKeyId: 'test-key', secretAccessKey: 'test-secret' };

test('DigitalOcean Spaces driver normalizes endpoint and virtual-host style', () => {
  const d = new DigitalOceanSpacesDriver({ bucket: 'assets', region: 'nyc3', credentials });
  assert.equal(d.provider, 'digitalocean');
  assert.equal(d.endpoint, 'nyc3.digitaloceanspaces.com');
  assert.equal(d.forcePathStyle, false);
});

test('Cloudflare R2 driver uses account endpoint and path style', () => {
  const d = new CloudflareR2Driver({ bucket: 'assets', accountId: 'abc123', credentials });
  assert.equal(d.provider, 'cloudflare-r2');
  assert.equal(d.region, 'auto');
  assert.equal(d.endpoint, 'abc123.r2.cloudflarestorage.com');
  assert.equal(d.forcePathStyle, true);
});

test('Wasabi and Backblaze B2 endpoints are provider presets', () => {
  const wasabi = new WasabiDriver({ bucket: 'assets', region: 'us-east-2', credentials });
  assert.equal(wasabi.endpoint, 's3.us-east-2.wasabisys.com');

  const b2 = new BackblazeB2Driver({ bucket: 'assets', region: 'us-west-004', credentials });
  assert.equal(b2.endpoint, 's3.us-west-004.backblazeb2.com');
  assert.equal(b2.forcePathStyle, true);
});

test('MinIO accepts custom http endpoint and preserves protocol on presigned URLs', () => {
  const minio = new MinioDriver({ bucket: 'assets', endpoint: 'http://127.0.0.1:9000', region: 'us-east-1', credentials });
  assert.equal(minio.endpoint, '127.0.0.1:9000');
  assert.equal(minio.protocol, 'http');
  assert.equal(minio.forcePathStyle, true);
  assert.match(minio.presign({ method: 'GET', key: 'a.txt' }).url, /^http:\/\/127\.0\.0\.1:9000\/assets\/a\.txt\?/);
});

test('provider resolver exposes normalized config', () => {
  const out = resolveS3CompatibleProvider({ provider: 'spaces', bucket: 'x', region: 'sfo3', credentials });
  assert.equal(out.provider, 'digitalocean');
  assert.equal(out.endpoint, 'sfo3.digitaloceanspaces.com');
});


