'use strict';

import { S3Driver } from './S3Driver.js';

const PROVIDER_ALIASES = Object.freeze({
  aws: 'aws',
  s3: 'aws',

  spaces: 'digitalocean',
  do: 'digitalocean',
  'do-spaces': 'digitalocean',
  digitalocean: 'digitalocean',
  digitaloceanspaces: 'digitalocean',
  'digitalocean-spaces': 'digitalocean',
  'digital-ocean': 'digitalocean',
  'digital-ocean-spaces': 'digitalocean',

  r2: 'cloudflare-r2',
  cloudflare: 'cloudflare-r2',
  'cloudflare-r2': 'cloudflare-r2',

  wasabi: 'wasabi',

  b2: 'backblaze-b2',
  backblaze: 'backblaze-b2',
  'backblaze-b2': 'backblaze-b2',

  minio: 'minio',
  ceph: 'ceph',
  radosgw: 'ceph',
  garage: 'garage',
  seaweedfs: 'seaweedfs',

  linode: 'linode',
  akamai: 'linode',
  'linode-objects': 'linode',
  'linode-object-storage': 'linode',

  vultr: 'vultr',
  'vultr-objects': 'vultr',

  scaleway: 'scaleway',
  scw: 'scaleway',
  'scaleway-objects': 'scaleway',

  oracle: 'oracle',
  oci: 'oracle',

  'google-s3': 'google-s3',
  'gcs-s3': 'google-s3',
  'google-hmac': 'google-s3',
});

const DEFAULT_REGION = 'us-east-1';

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function lower(value, fallback = '') {
  const s = String(value ?? fallback).trim().toLowerCase();
  return s || fallback;
}

function normalizeProvider(value) {
  const raw = lower(value, 's3');
  return PROVIDER_ALIASES[raw] || raw;
}

function cleanEndpoint(value) {
  if (value == null || value === '') return null;
  return String(value).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function inferProtocol(options = {}) {
  if (options.protocol) return String(options.protocol).replace(/:$/, '').toLowerCase();
  if (options.scheme) return String(options.scheme).replace(/:$/, '').toLowerCase();
  const endpoint = String(options.endpoint || options.endpointUrl || options.endpoint_url || options.host || '').trim();
  const match = /^(https?):\/\//i.exec(endpoint);
  if (match) return match[1].toLowerCase();
  return options.secure === false ? 'http' : 'https';
}

function inferCredentials(options = {}) {
  const credentials = options.credentials || {};
  return {
    accessKeyId: firstDefined(
      credentials.accessKeyId,
      credentials.access_key_id,
      credentials.key,
      options.accessKeyId,
      options.access_key_id,
      options.key,
      options.keyId,
    ),
    secretAccessKey: firstDefined(
      credentials.secretAccessKey,
      credentials.secret_access_key,
      credentials.secret,
      options.secretAccessKey,
      options.secret_access_key,
      options.secret,
    ),
    sessionToken: firstDefined(
      credentials.sessionToken,
      credentials.session_token,
      options.sessionToken,
      options.session_token,
    ),
  };
}

function required(name, value, provider) {
  if (value === undefined || value === null || value === '') {
    throw new Error(`[RNFS:S3CompatibleDriver] ${name} is required for provider '${provider}'`);
  }
  return value;
}

function defaultRegion(provider, options = {}) {
  const region = firstDefined(options.region, options.location, options.locationConstraint, options.location_constraint);
  if (region) return String(region);
  if (provider === 'cloudflare-r2') return 'auto';
  if (provider === 'google-s3') return 'auto';
  return DEFAULT_REGION;
}

function endpointForProvider(provider, options = {}, region = DEFAULT_REGION) {
  const explicit = cleanEndpoint(options.endpoint || options.endpointUrl || options.endpoint_url || options.host);
  if (explicit) return explicit;

  switch (provider) {
    case 'aws':
      return `s3.${region}.amazonaws.com`;
    case 'digitalocean':
      return `${required('region', region, provider)}.digitaloceanspaces.com`;
    case 'cloudflare-r2': {
      const accountId = required('accountId', options.accountId || options.account_id || options.account, provider);
      return `${accountId}.r2.cloudflarestorage.com`;
    }
    case 'wasabi':
      return `s3.${required('region', region, provider)}.wasabisys.com`;
    case 'backblaze-b2':
      return `s3.${required('region', region, provider)}.backblazeb2.com`;
    case 'linode':
      return `${required('region', region, provider)}.linodeobjects.com`;
    case 'vultr':
      return `${required('region', region, provider)}.vultrobjects.com`;
    case 'scaleway':
      return `s3.${required('region', region, provider)}.scw.cloud`;
    case 'oracle': {
      const namespace = required('namespace', options.namespace || options.tenancyNamespace || options.tenancy_namespace, provider);
      return `${namespace}.compat.objectstorage.${required('region', region, provider)}.oraclecloud.com`;
    }
    case 'google-s3':
      return 'storage.googleapis.com';
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
      throw new Error(`[RNFS:S3CompatibleDriver] endpoint is required for provider '${provider}'`);
    default:
      throw new Error(`[RNFS:S3CompatibleDriver] Unknown S3-compatible provider '${provider}'. Provide endpoint or add a provider preset.`);
  }
}

function defaultForcePathStyle(provider, options = {}) {
  if (typeof options.forcePathStyle === 'boolean') return options.forcePathStyle;
  if (typeof options.pathStyle === 'boolean') return options.pathStyle;
  if (typeof options.path_style === 'boolean') return options.path_style;

  switch (provider) {
    case 'cloudflare-r2':
    case 'backblaze-b2':
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
    case 'oracle':
    case 'google-s3':
      return true;
    default:
      return false;
  }
}

function displayName(provider) {
  return provider.replace(/(^|-)([a-z])/g, (_, dash, ch) => `${dash}${ch.toUpperCase()}`);
}

export function normalizeS3CompatibleOptions(options = {}) {
  const provider = normalizeProvider(options.provider || options.driver || options.type || 's3');
  const region = defaultRegion(provider, options);
  const endpoint = endpointForProvider(provider, options, region);
  const protocol = inferProtocol(options);
  const forcePathStyle = defaultForcePathStyle(provider, options);
  const credentials = inferCredentials(options);
  return { ...options, provider, region, endpoint, protocol, forcePathStyle, credentials };
}

export function resolveS3CompatibleProvider(options = {}) {
  const normalized = normalizeS3CompatibleOptions(options);
  return {
    provider: normalized.provider,
    region: normalized.region,
    endpoint: normalized.endpoint,
    protocol: normalized.protocol,
    forcePathStyle: normalized.forcePathStyle,
  };
}

/**
 * S3-compatible provider adapter.
 *
 * Provider drivers stay tiny: they normalize provider endpoints and then use
 * the core S3Driver for SigV4 signing, reads, writes, lists, copies, and multipart.
 */
export class S3CompatibleDriver extends S3Driver {
  constructor(options = {}) {
    const cfg = normalizeS3CompatibleOptions(options);
    if (!cfg.credentials.accessKeyId || !cfg.credentials.secretAccessKey) {
      throw new Error(`[RNFS:S3CompatibleDriver] accessKeyId and secretAccessKey are required for provider '${cfg.provider}'`);
    }

    super({
      ...options,
      provider: cfg.provider,
      region: cfg.region,
      endpoint: cfg.endpoint,
      protocol: cfg.protocol,
      forcePathStyle: cfg.forcePathStyle,
      bucket: required('bucket', options.bucket, cfg.provider),
      credentials: cfg.credentials,
      name: options.name || `${displayName(cfg.provider)}Driver`,
    });

    this.provider = cfg.provider;
    this.providerEndpoint = cfg.endpoint;
  }

  describe() {
    return Object.freeze({
      ...super.describe(),
      driver: 's3-compatible',
      provider: this.provider,
      bucket: this.bucket,
      region: this.region,
      endpoint: this.endpoint,
      protocol: this.protocol,
      forcePathStyle: this.forcePathStyle,
    });
  }
}

export function createS3CompatibleDriver(options = {}) {
  return new S3CompatibleDriver(options);
}

function withProvider(provider, options = {}) {
  return { ...options, provider };
}

export class DigitalOceanSpacesDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('digitalocean', options)); }
}
export class CloudflareR2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('cloudflare-r2', options)); }
}
export class WasabiDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('wasabi', options)); }
}
export class BackblazeB2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('backblaze-b2', options)); }
}
export class LinodeObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('linode', options)); }
}
export class VultrObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('vultr', options)); }
}
export class ScalewayObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('scaleway', options)); }
}
export class MinioDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('minio', options)); }
}
export class CephObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('ceph', options)); }
}


