'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRNFS } from '../src/fs/index.js';
import { normalizeS3CompatibleOptions } from '../src/fs/drivers/index.js';

const creds = { accessKeyId: 'ak_test', secretAccessKey: 'sk_test' };

test('S3-compatible provider aliases normalize common object stores without network calls', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: {
      spaces: { driver: 'spaces', bucket: 'assets', region: 'nyc3', credentials: creds },
      r2: { driver: 'r2', bucket: 'assets', accountId: 'account123', credentials: creds },
      wasabi: { driver: 'wasabi', bucket: 'assets', region: 'us-east-1', credentials: creds },
      b2: { driver: 'backblaze-b2', bucket: 'assets', region: 'us-west-004', credentials: creds },
      linode: { driver: 'linode', bucket: 'assets', region: 'us-east-1', credentials: creds },
      vultr: { driver: 'vultr', bucket: 'assets', region: 'ewr1', credentials: creds },
      scaleway: { driver: 'scaleway', bucket: 'assets', region: 'fr-par', credentials: creds },
      minio: { driver: 'minio', bucket: 'assets', endpoint: 'http://127.0.0.1:9000', credentials: creds },
    },
  });

  assert.equal(fs.mounts.get('spaces').driver.endpoint, 'nyc3.digitaloceanspaces.com');
  assert.equal(fs.mounts.get('spaces').driver.forcePathStyle, false);
  assert.equal(fs.mounts.get('r2').driver.endpoint, 'account123.r2.cloudflarestorage.com');
  assert.equal(fs.mounts.get('r2').driver.region, 'auto');
  assert.equal(fs.mounts.get('r2').driver.forcePathStyle, true);
  assert.equal(fs.mounts.get('wasabi').driver.endpoint, 's3.us-east-1.wasabisys.com');
  assert.equal(fs.mounts.get('b2').driver.endpoint, 's3.us-west-004.backblazeb2.com');
  assert.equal(fs.mounts.get('linode').driver.endpoint, 'us-east-1.linodeobjects.com');
  assert.equal(fs.mounts.get('vultr').driver.endpoint, 'ewr1.vultrobjects.com');
  assert.equal(fs.mounts.get('scaleway').driver.endpoint, 's3.fr-par.scw.cloud');

  const minio = fs.mounts.get('minio').driver;
  assert.equal(minio.endpoint, '127.0.0.1:9000');
  assert.equal(minio.protocol, 'http');
  assert.equal(minio.forcePathStyle, true);
  assert.match(minio.presign({ method: 'GET', key: 'avatars/a.png' }).url, /^http:\/\/127\.0\.0\.1:9000\/assets\/avatars\/a\.png\?/);

  await fs.close();
});

test('S3-compatible normalizer accepts top-level credential aliases', () => {
  const cfg = normalizeS3CompatibleOptions({
    provider: 'digital-ocean-spaces',
    bucket: 'assets',
    region: 'sfo3',
    key: 'access',
    secret: 'secret',
  });

  assert.equal(cfg.provider, 'digitalocean');
  assert.equal(cfg.endpoint, 'sfo3.digitaloceanspaces.com');
  assert.equal(cfg.protocol, 'https');
  assert.equal(cfg.credentials.accessKeyId, 'access');
  assert.equal(cfg.credentials.secretAccessKey, 'secret');
});


