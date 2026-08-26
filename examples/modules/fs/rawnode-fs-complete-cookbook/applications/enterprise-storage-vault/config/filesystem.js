import path from 'node:path';
export function vaultFilesystemConfig(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const env = options.environment || process.env.APP_ENV || 'development';
  const production = env === 'production';
  const test = env === 'test';
  const privateMount = production ? {
    driver: process.env.VAULT_S3_DRIVER || 's3',
    bucket: process.env.VAULT_S3_BUCKET,
    region: process.env.VAULT_S3_REGION || 'us-east-1',
    endpoint: process.env.VAULT_S3_ENDPOINT || undefined,
    forcePathStyle: process.env.VAULT_S3_PATH_STYLE === 'true',
    credentials: { accessKeyId: process.env.VAULT_S3_ACCESS_KEY_ID, secretAccessKey: process.env.VAULT_S3_SECRET_ACCESS_KEY, sessionToken: process.env.VAULT_S3_SESSION_TOKEN || undefined },
    visibility: 'private', required: true,
  } : options.privateMount || { driver:'local', root:path.join(root,'storage/vault/private'), fsync:!test, followSymlinks:false, visibility:'private', required:true };
  return {
    enabled:true, default:'private', compatibility:{profile:production?'production':'compat'}, strictConfig:production, failFast:true,
    execution:{maxConcurrent:32,maxQueued:512,maxInFlightBytes:'256mb',maxQueuedBytes:'1gb',defaultTimeoutMs:30_000,historyLimit:256,closeTimeoutMs:10_000},
    audit:{enabled:true,dir:path.join(root,'storage/logs/vault-rnfs'),fsync:production,overflow:production?'reject':'drop-oldest',failurePolicy:production?'error':'isolate'},
    metrics:{enabled:true,prefix:'rawnode_vault_fs',historyLimit:256,maxSeries:512},
    health:{enabled:true,heartbeatMs:0,probe:false,timeoutMs:1_000},
    limits:{maxBytes:'1gb',maxPathBytes:4096,maxPathDepth:128,maxSegmentBytes:255,maxListItems:250,maxListScan:25_000},
    network:{allowHttp:false,allowPrivateNetworks:false,allowedHosts:production?(process.env.VAULT_STORAGE_ALLOWED_HOSTS||'').split(',').filter(Boolean):[],maxRedirects:0},
    encryption:{enabled:true,formatVersion:1}, integrity:{verifyAfterCopy:true},
    reconciliation:{maxRecords:10_000},
    tenancy:{enabled:true,prefix:'tenants',pathStrategy:'hashed'},
    policies:{defaultEffect:'deny',roles:{vault_admin:{allow:[{actions:['*'],resources:['*']}]},vault_reader:{allow:[{actions:['read'],resources:['*']}]},vault_writer:{allow:[{actions:['read','write'],resources:['*']}]}},rules:[]},
    metadata: options.metadata || {driver:production?'rawmongo':'memory',database:process.env.FS_METADATA_DATABASE||'rawnode',collection:process.env.FS_METADATA_COLLECTION||'rnfs_objects',maxSearchLimit:100,maxScan:10_000},
    mounts:{private:privateMount,archive:options.archiveMount||{driver:'local',root:path.join(root,'storage/vault/archive'),fsync:!test,visibility:'private'},memory:{driver:'memory',maxBytes:'32mb'}},
  };
}
export default vaultFilesystemConfig();
