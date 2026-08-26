import assert from 'node:assert/strict';
import { resolveS3CompatibleProvider } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export const PROVIDER_RECIPES = Object.freeze([
  { provider: 'digitalocean', driver: 'spaces', env: ['DO_SPACES_BUCKET','DO_SPACES_REGION','DO_SPACES_KEY','DO_SPACES_SECRET'], region: 'nyc3', pathStyle: false },
  { provider: 'cloudflare-r2', driver: 'r2', env: ['R2_BUCKET','R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY'], region: 'auto', pathStyle: true },
  { provider: 'wasabi', driver: 'wasabi', env: ['WASABI_BUCKET','WASABI_REGION','WASABI_ACCESS_KEY_ID','WASABI_SECRET_ACCESS_KEY'], region: 'us-east-1', pathStyle: false },
  { provider: 'backblaze-b2', driver: 'backblaze-b2', env: ['B2_BUCKET','B2_REGION','B2_KEY_ID','B2_APPLICATION_KEY'], region: 'us-west-004', pathStyle: true },
  { provider: 'linode', driver: 'linode', env: ['LINODE_BUCKET','LINODE_REGION','LINODE_ACCESS_KEY','LINODE_SECRET_KEY'], region: 'us-east-1', pathStyle: false },
  { provider: 'vultr', driver: 'vultr', env: ['VULTR_BUCKET','VULTR_REGION','VULTR_ACCESS_KEY','VULTR_SECRET_KEY'], region: 'ewr1', pathStyle: false },
  { provider: 'scaleway', driver: 'scaleway', env: ['SCALEWAY_BUCKET','SCALEWAY_REGION','SCALEWAY_ACCESS_KEY','SCALEWAY_SECRET_KEY'], region: 'fr-par', pathStyle: false },
  { provider: 'minio', driver: 'minio', env: ['MINIO_BUCKET','MINIO_ENDPOINT','MINIO_ACCESS_KEY','MINIO_SECRET_KEY'], endpoint: 'https://minio.example.test', pathStyle: true, privateNetworkException: 'development-only explicit allowlist' },
  { provider: 'ceph', driver: 'ceph', env: ['CEPH_BUCKET','CEPH_ENDPOINT','CEPH_ACCESS_KEY','CEPH_SECRET_KEY'], endpoint: 'https://ceph.example.test', pathStyle: true },
  { provider: 'garage', driver: 'garage', env: ['GARAGE_BUCKET','GARAGE_ENDPOINT','GARAGE_ACCESS_KEY','GARAGE_SECRET_KEY'], endpoint: 'https://garage.example.test', pathStyle: true },
  { provider: 'seaweedfs', driver: 'seaweedfs', env: ['SEAWEEDFS_BUCKET','SEAWEEDFS_ENDPOINT','SEAWEEDFS_ACCESS_KEY','SEAWEEDFS_SECRET_KEY'], endpoint: 'https://seaweed.example.test', pathStyle: true },
  { provider: 'oracle', driver: 'oracle', env: ['OCI_BUCKET','OCI_NAMESPACE','OCI_REGION','OCI_ACCESS_KEY','OCI_SECRET_KEY'], region: 'us-ashburn-1', namespace: 'example-namespace', pathStyle: true },
  { provider: 'google-s3', driver: 'google-s3', env: ['GCS_HMAC_BUCKET','GCS_HMAC_ACCESS_KEY','GCS_HMAC_SECRET_KEY'], region: 'auto', pathStyle: true },
]);

export async function run() {
  const resolved = PROVIDER_RECIPES.map((recipe) => {
    const value = resolveS3CompatibleProvider({
      provider: recipe.provider,
      bucket: 'example-bucket',
      region: recipe.region,
      endpoint: recipe.endpoint,
      accountId: recipe.provider === 'cloudflare-r2' ? 'account-id' : undefined,
      namespace: recipe.namespace,
      accessKeyId: 'example-key',
      secretAccessKey: 'example-secret',
    });
    assert.equal(value.provider, recipe.provider);
    assert.equal(value.forcePathStyle, recipe.pathStyle);
    assert.equal(value.protocol, 'https');
    return { ...recipe, endpointResolved: value.endpoint, protocol: value.protocol, forcePathStyle: value.forcePathStyle, presign: 'SigV4 via S3-compatible driver' };
  });
  return { ok: true, validation: 'Configuration and preset resolution verified; external-provider validation required', providers: resolved };
}

await runMain(import.meta.url, run);
