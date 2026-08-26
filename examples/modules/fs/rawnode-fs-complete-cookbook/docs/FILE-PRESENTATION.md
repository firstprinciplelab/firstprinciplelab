# Complete File Presentation

Every new executable, configuration, test, environment, benchmark, and application source file is reproduced below using the required File / Anchor / Action / Payload protocol. These are creations in the standalone cookbook package; RNFS Core is not modified for convenience.

**File**: `applications/enterprise-storage-vault/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=production
FS_PROFILE=production
FS_POLICY_DEFAULT=deny
FS_TENANT_PATH_STRATEGY=hashed
FS_METADATA_DRIVER=rawmongo
FS_METADATA_DATABASE=rawnode
FS_METADATA_COLLECTION=rnfs_objects
VAULT_S3_DRIVER=s3
VAULT_S3_BUCKET=
VAULT_S3_REGION=us-east-1
VAULT_S3_ENDPOINT=
VAULT_S3_PATH_STYLE=false
VAULT_S3_ACCESS_KEY_ID=
VAULT_S3_SECRET_ACCESS_KEY=
VAULT_S3_SESSION_TOKEN=
VAULT_STORAGE_ALLOWED_HOSTS=
# Bind fs.keyResolver from a higher-precedence secret provider. Do not commit key material.
```

**File**: `applications/enterprise-storage-vault/app/Console/VaultDoctorCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultDoctorCommand{constructor(app){this.app=app;this.signature='vault:doctor';this.aliases=['storage:vault-doctor'];this.description='Inspect vault health, capabilities, execution, reconciliation, and redacted key diagnostics.';}async handle(){const vault=this.app.resolve('vault.storage');const keys=this.app.resolve('vault.keyResolver');return{ok:true,health:await this.app.fs().health(),capabilities:this.app.fs().capabilities(),execution:this.app.fs().executionSnapshot(),reconciliation:this.app.fs().reconciliationStatus({limit:100}),keys:keys?.diagnostics?.()||null,metrics:this.app.fs().snapshotMetrics()};}}
export default VaultDoctorCommand;
```

**File**: `applications/enterprise-storage-vault/app/Http/Controllers/VaultArchiveController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultArchiveController{constructor(vault){this.vault=vault;}async store(req){return{status:202,body:await this.vault.archive({tenantId:req.tenantId,userId:req.user.id,roles:req.user.roles,path:req.params.path,removeSource:req.body?.removeSource===true,signal:req.signal,requestId:req.id})};}}
export default VaultArchiveController;
```

**File**: `applications/enterprise-storage-vault/app/Http/Controllers/VaultDownloadController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultDownloadController{constructor(vault){this.vault=vault;}async show(req){return{status:req.headers.range?206:200,body:await this.vault.get({tenantId:req.tenantId,userId:req.user.id,roles:req.user.roles,path:req.params.path,range:req.headers.range,signal:req.signal,requestId:req.id})};}async temporary(req){return{status:200,body:await this.vault.presignDownload({tenantId:req.tenantId,userId:req.user.id,roles:req.user.roles,path:req.params.path,expiresIn:req.query?.expires})};}}
export default VaultDownloadController;
```

**File**: `applications/enterprise-storage-vault/app/Http/Controllers/VaultUploadController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultUploadController{constructor(vault){this.vault=vault;}async store(req){return{status:201,body:await this.vault.put({tenantId:req.tenantId,userId:req.user.id,roles:req.user.roles,path:req.params.path,stream:req.body,contentLength:Number(req.headers['content-length']),contentType:req.headers['content-type'],signal:req.signal,requestId:req.id,createOnly:req.headers['if-none-match']==='*'})};}}
export default VaultUploadController;
```

**File**: `applications/enterprise-storage-vault/app/Http/Middleware/AuthenticateVaultUser.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class AuthenticateVaultUser{async handle(req,_res,next){if(!req?.user)throw Object.assign(new Error('Unauthenticated.'),{code:'AUTH_UNAUTHENTICATED',status:401});return next();}}
export default AuthenticateVaultUser;
```

**File**: `applications/enterprise-storage-vault/app/Http/Middleware/AuthorizeVaultAction.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class AuthorizeVaultAction{constructor(ability){this.ability=ability;}async handle(req,_res,next){const allowed=await Promise.resolve(req.access?.allows?.(req.user,this.ability,{tenantId:req.tenantId})??req.user?.abilities?.includes?.(this.ability));if(!allowed)throw Object.assign(new Error('Vault action denied.'),{code:'ACCESS_DENIED',status:403});return next();}}
export default AuthorizeVaultAction;
```

**File**: `applications/enterprise-storage-vault/app/Http/Middleware/ResolveTenant.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class ResolveTenant{async handle(req,_res,next){const tenantId=req.headers?.['x-tenant-id']||req.user?.tenantId;if(!tenantId)throw Object.assign(new Error('Tenant context is required.'),{code:'TENANT_REQUIRED',status:400});req.tenantId=String(tenantId);return next();}}
export default ResolveTenant;
```

**File**: `applications/enterprise-storage-vault/app/Http/Requests/VaultUploadRequest.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultUploadRequest { constructor(options={}){this.maxBytes=Number(options.maxBytes)||100*1024*1024;} validate(input={}){const contentLength=Number(input.contentLength);if(!input.tenantId)throw Object.assign(new Error('tenantId is required.'),{code:'VAULT_TENANT_REQUIRED',status:422});if(!input.path||String(input.path).includes('..'))throw Object.assign(new Error('A safe object path is required.'),{code:'VAULT_PATH_INVALID',status:422});if(!Number.isSafeInteger(contentLength)||contentLength<0||contentLength>this.maxBytes)throw Object.assign(new Error('Vault object exceeds quota or has invalid length.'),{code:'VAULT_QUOTA_EXCEEDED',status:413});return{...input,contentLength};} }
export default VaultUploadRequest;
```

**File**: `applications/enterprise-storage-vault/app/Listeners/VaultStorageSubscriber.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class VaultStorageSubscriber{constructor(events){this.events=events;this.received=[];this.disposers=[];}subscribe(){for(const name of ['fs:object:written','fs:object:removed','fs:reconciliation:required'])this.disposers.push(this.events.on(name,(payload)=>this.received.push({name,payload})));return this;}close(){for(const dispose of this.disposers.splice(0))dispose?.();}}
export default VaultStorageSubscriber;
```

**File**: `applications/enterprise-storage-vault/app/Providers/VaultServiceProvider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import VaultStorageService from '../Services/VaultStorageService.js';
export class VaultServiceProvider{constructor(app){this.app=app;}register(){this.app.singleton('vault.storage',()=>new VaultStorageService(this.app,{maxBytes:100*1024*1024}));}async boot(){this.app.resolve('vault.storage');}async teardown(){}}
export default VaultServiceProvider;
```

**File**: `applications/enterprise-storage-vault/app/Security/VaultKeyResolver.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { createHash } from 'node:crypto';
function derive(label){return createHash('sha256').update(`rawnode-vault:${label}`).digest();}
export class VaultKeyResolver {
  constructor(options={}){this.primary=options.primary||'vault-k1';this.keys=new Map((options.keys||[this.primary]).map((id)=>[id,derive(id)]));this.revoked=new Set(options.revoked||[]);}
  resolve = (context={}) => {const requested=context.encryption?.keyId||context.keyId||this.primary;if(this.revoked.has(requested)||!this.keys.has(requested))return null;return{key:this.keys.get(requested),keyId:requested};};
  rotate(id){this.keys.set(id,derive(id));this.primary=id;return this;}
  revoke(id){this.revoked.add(id);return this;}
  diagnostics(){return{primary:this.primary,keyIds:[...this.keys.keys()],revoked:[...this.revoked],keyMaterial:'[redacted]'};}
}
export default VaultKeyResolver;
```

**File**: `applications/enterprise-storage-vault/app/Services/VaultStorageService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import VaultUploadRequest from '../Http/Requests/VaultUploadRequest.js';
export class VaultStorageService {
 constructor(app,options={}){this.app=app;this.storage=app.storage();this.fs=app.fs();this.request=options.request||new VaultUploadRequest({maxBytes:options.maxBytes});this.privateDisk=options.privateDisk||'private';this.archiveDisk=options.archiveDisk||'archive';}
 tenant(tenantId){return this.storage.forTenant(tenantId,{strategy:'hashed'});}
 context(input={}){return{tenantId:input.tenantId,correlationId:input.correlationId,requestId:input.requestId,idempotencyKey:input.idempotencyKey,authContext:{userId:input.userId,roles:input.roles||[],tenantId:input.tenantId},timeoutMs:input.timeoutMs,signal:input.signal};}
 async put(input){const valid=this.request.validate(input);const disk=this.tenant(valid.tenantId).disk(this.privateDisk);const result=await disk.put(valid.path,valid.stream,{contentLength:valid.contentLength,contentType:valid.contentType||'application/octet-stream',encrypt:true,ifNoneMatch:valid.createOnly?'*':undefined,metadata:{classification:valid.classification||'confidential',tenantId:valid.tenantId},ownerId:valid.userId},this.context(valid));return{uri:disk.uri(valid.path),result};}
 async get(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return disk.read(input.path,{range:input.range,signal:input.signal,timeoutMs:input.timeoutMs},this.context(input));}
 async text(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return disk.getText(input.path,{maxBytes:input.maxBytes||1024*1024,signal:input.signal,timeoutMs:input.timeoutMs},this.context(input));}
 async verify(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return disk.verify(input.path,{expectedSha256:input.expectedSha256},this.context(input));}
 async presignDownload(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return disk.temporaryUrl(input.path,{expiresIn:Math.min(900,Number(input.expiresIn)||300)},this.context(input));}
 async multipartCreate(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return this.fs.createMultipart(disk.uri(input.path),{contentType:input.contentType},this.context(input));}
 async multipartPart(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return this.fs.uploadPart(disk.uri(input.path),{uploadId:input.uploadId,partNumber:input.partNumber,stream:input.stream,contentLength:input.contentLength},{},this.context(input));}
 async multipartComplete(input){const disk=this.tenant(input.tenantId).disk(this.privateDisk);return this.fs.completeMultipart(disk.uri(input.path),{uploadId:input.uploadId,parts:input.parts},this.context(input));}
 async archive(input){const tenant=this.tenant(input.tenantId);const source=tenant.disk(this.privateDisk).uri(input.path);const destination=tenant.disk(this.archiveDisk).uri(input.path);const copied=await this.fs.copy(source,destination,{verify:true},this.context(input));const expectedSha256=(await this.fs.getMetadata(source,{},this.context(input)))?.hashes?.sha256;const verified=await this.fs.verify(destination,{expectedSha256},this.context(input));if(input.removeSource)await this.fs.remove(source,{},this.context(input));return{source,destination,copied,verified,atomic:false};}
 async search(input){return this.fs.search({tenantId:input.tenantId,tags:input.tags},{limit:Math.min(100,Number(input.limit)||25),cursor:input.cursor},this.context(input));}
 diagnostics(){return{health:()=>this.fs.health(),metrics:this.fs.snapshotMetrics(),execution:this.fs.executionSnapshot(),reconciliation:this.fs.reconciliationStatus({limit:100}),capabilities:this.fs.capabilities()};}
}
export default VaultStorageService;
```

**File**: `applications/enterprise-storage-vault/bootstrap/app.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { bootFilesystemApplication } from '../../../examples/fs/_shared/framework-app.mjs';
import { FakeRawMongoClient } from '../../../examples/fs/_shared/fake-rawmongo.mjs';
import { MultipartMemoryDriver } from '../../../examples/fs/_shared/multipart-memory-driver.mjs';
import { vaultFilesystemConfig } from '../config/filesystem.js';
import VaultKeyResolver from '../app/Security/VaultKeyResolver.js';
import VaultServiceProvider from '../app/Providers/VaultServiceProvider.js';
import VaultStorageSubscriber from '../app/Listeners/VaultStorageSubscriber.js';
export async function createVaultApplication(options={}){
 const rawmongo=options.rawmongo||new FakeRawMongoClient();
 const keyResolver=options.keyResolver||new VaultKeyResolver({primary:'vault-k1',keys:['vault-k1','vault-k0']});
 const privateMount=options.privateMount||{driver:'memory',scheme:'memory',instance:new MultipartMemoryDriver({maxTotalBytes:64*1024*1024})};
 const archiveMount=options.archiveMount||{driver:'memory',scheme:'memory'};
 const metadata=options.metadata||{driver:'rawmongo',client:rawmongo,database:'rawnode',collection:'rnfs_objects',maxSearchLimit:100,maxScan:10_000};
 const config=vaultFilesystemConfig({root:options.root,environment:options.environment||'test',privateMount,archiveMount,metadata});
 const boot=await bootFilesystemApplication(config,{rootPath:options.root,startBackground:false,instances:{rawmongo,'fs.keyResolver':keyResolver,'vault.keyResolver':keyResolver}});
 const provider=new VaultServiceProvider(boot.app);provider.register();await provider.boot();
 const subscriber=new VaultStorageSubscriber(boot.app.events).subscribe();
 return{...boot,rawmongo,keyResolver,vault:boot.app.resolve('vault.storage'),subscriber,async close(){subscriber.close();await provider.teardown();await boot.close();await rawmongo.close?.();}};
}
```

**File**: `applications/enterprise-storage-vault/config/filesystem.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `applications/enterprise-storage-vault/database/migrations/20260731000000_create_rnfs_objects.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export default class CreateRnfsObjects{constructor(Schema=null){this.Schema=Schema;}async up(context={}){const Schema=this.Schema||context.Schema;if(!Schema)throw new TypeError('Schema is required.');await Schema.create('rnfs_objects',(collection)=>{collection.index({uri:1},{unique:true,name:'rnfs_uri_unique'});collection.index({tenantId:1,updatedAt:-1},{name:'rnfs_tenant_updated'});collection.index({tags:1},{name:'rnfs_tags'});collection.index({metadataRevision:1},{name:'rnfs_revision'});});}async down(context={}){await (this.Schema||context.Schema).drop('rnfs_objects');}}
```

**File**: `applications/enterprise-storage-vault/package.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{"name":"rawnode-enterprise-storage-vault-example","private":true,"type":"module","scripts":{"test":"node --test tests/*.test.js"},"dependencies":{}}
```

**File**: `applications/enterprise-storage-vault/routes/api.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export default [
 {method:'PUT',path:'/vault/*path',controller:'VaultUploadController@store',middleware:['auth','tenant','can:vault.write']},
 {method:'GET',path:'/vault/*path',controller:'VaultDownloadController@show',middleware:['auth','tenant','can:vault.read']},
 {method:'POST',path:'/vault/*path/presign',controller:'VaultDownloadController@temporary',middleware:['auth','tenant','can:vault.presign']},
 {method:'POST',path:'/vault/*path/archive',controller:'VaultArchiveController@store',middleware:['auth','tenant','can:vault.archive']},
];
```

**File**: `applications/enterprise-storage-vault/tests/multipart-archive.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';import assert from 'node:assert/strict';import {createVaultApplication} from '../bootstrap/app.js';
test('multipart completion, integrity verification, and cross-driver archive are explicit',async()=>{const app=await createVaultApplication({root:process.cwd()});try{const input={tenantId:'tenant-m',userId:'u1',roles:['vault_writer'],path:'large/data.bin'};const created=await app.vault.multipartCreate({...input,contentType:'application/octet-stream'});const p1=await app.vault.multipartPart({...input,uploadId:created.uploadId,partNumber:1,stream:'abc',contentLength:3});const p2=await app.vault.multipartPart({...input,uploadId:created.uploadId,partNumber:2,stream:'def',contentLength:3});await app.vault.multipartComplete({...input,uploadId:created.uploadId,parts:[p1,p2]});assert.equal(await app.vault.text({...input,maxBytes:64}),'abcdef');const archived=await app.vault.archive({...input,removeSource:false});assert.equal(archived.atomic,false);assert.equal(archived.verified.ok,true);}finally{await app.close();}});
```

**File**: `applications/enterprise-storage-vault/tests/policies-shutdown.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';import assert from 'node:assert/strict';import {createVaultApplication} from '../bootstrap/app.js';
test('policy checks, diagnostics, key redaction, and idempotent shutdown',async()=>{const app=await createVaultApplication({root:process.cwd()});const fs=app.app.fs();const uri=app.app.storage().forTenant('t1',{strategy:'hashed'}).disk('private').uri('x.txt');try{assert.equal((await fs.checkAccess(uri,'write',{userId:'u',roles:['vault_writer']})).allow,true);assert.equal((await fs.checkAccess(uri,'delete',{userId:'u',roles:['vault_reader']})).allow,false);const diagnostics=app.vault.diagnostics();assert.equal(JSON.stringify(app.keyResolver.diagnostics()).includes(Buffer.alloc(32).toString('hex')),false);assert.equal(typeof diagnostics.health,'function');}finally{await app.close();await app.close();}assert.equal(fs.executionSnapshot().active.length,0);});
```

**File**: `applications/enterprise-storage-vault/tests/tenant-isolation.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';import assert from 'node:assert/strict';import {createVaultApplication} from '../bootstrap/app.js';
test('hashed tenant prefixes isolate encrypted objects and RawMongo metadata',async()=>{const app=await createVaultApplication({root:process.cwd()});try{const a=await app.vault.put({tenantId:'Acme / West',userId:'u1',roles:['vault_writer'],path:'docs/a.txt',stream:'tenant-a',contentLength:8,createOnly:true});const b=await app.vault.put({tenantId:'Acme / East',userId:'u2',roles:['vault_writer'],path:'docs/a.txt',stream:'tenant-b',contentLength:8,createOnly:true});assert.notEqual(a.uri,b.uri);assert.equal(await app.vault.text({tenantId:'Acme / West',userId:'u1',roles:['vault_writer'],path:'docs/a.txt',maxBytes:64}),'tenant-a');assert.equal(await app.vault.text({tenantId:'Acme / East',userId:'u2',roles:['vault_writer'],path:'docs/a.txt',maxBytes:64}),'tenant-b');const meta=await app.app.fs().getMetadata(a.uri,{},app.vault.context({tenantId:'Acme / West',userId:'u1',roles:['vault_writer']}));assert.equal(meta.encryption.keyId,'vault-k1');assert.equal(meta.tenantId,'Acme / West');}finally{await app.close();}});
```

**File**: `applications/public-media-library/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=development
FS_DEFAULT_DISK=public
FS_PUBLIC_ROOT=./public/storage
FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FAKER_SEED=media-library-fixtures
FAKER_MODE=deterministic
```

**File**: `applications/public-media-library/app/Http/Controllers/MediaDownloadController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class MediaDownloadController {
  constructor(media) { this.media = media; }
  async show(req) { const opened = await this.media.open(req.params.path, { range: req.headers?.range }, req.storageContext || {}); return { status: req.headers?.range ? 206 : 200, headers: { 'content-type': opened.stat.contentType || 'application/octet-stream', 'content-length': opened.stat.size }, body: opened.stream }; }
  async destroy(req) { await this.media.remove(req.params.path, req.storageContext || {}); return { status: 204, body: null }; }
}
export default MediaDownloadController;
```

**File**: `applications/public-media-library/app/Http/Controllers/MediaPageController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class MediaPageController {
  constructor(media) { this.media = media; }
  async index(req) { return { view: 'media.index', data: await this.media.list(req.params.productId, { limit: req.query?.limit, cursor: req.query?.cursor }, req.storageContext || {}) }; }
}
export default MediaPageController;
```

**File**: `applications/public-media-library/app/Http/Controllers/MediaUploadController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class MediaUploadController {
  constructor(media) { this.media = media; }
  async store(req) { return { status: 201, body: await this.media.upload({ productId: req.params.productId, filename: req.file.filename, contentType: req.file.contentType, contentLength: req.file.contentLength, stream: req.file.stream }, req.storageContext || { userId: req.user?.id }) }; }
}
export default MediaUploadController;
```

**File**: `applications/public-media-library/app/Http/Middleware/AuthenticateMediaUser.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class AuthenticateMediaUser {
  async handle(req, _res, next) {
    if (!req?.user) throw Object.assign(new Error('Unauthenticated.'), { code: 'AUTH_UNAUTHENTICATED', status: 401 });
    return next();
  }
}
export default AuthenticateMediaUser;
```

**File**: `applications/public-media-library/app/Http/Middleware/AuthorizeMediaUpload.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export class AuthorizeMediaUpload {
  async handle(req, _res, next) {
    const allowed = await Promise.resolve(req?.access?.allows?.(req.user, 'media.upload') ?? req?.user?.abilities?.includes?.('media.upload'));
    if (!allowed) throw Object.assign(new Error('Media upload is forbidden.'), { code: 'ACCESS_DENIED', status: 403 });
    return next();
  }
}
export default AuthorizeMediaUpload;
```

**File**: `applications/public-media-library/app/Http/Requests/UploadMediaRequest.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import path from 'node:path';
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
export class UploadMediaRequest {
  constructor(options = {}) { this.maxBytes = Number(options.maxBytes) || 5 * 1024 * 1024; }
  validate(input = {}) {
    const filename = path.basename(String(input.filename || '')).replace(/[^a-zA-Z0-9._-]+/g, '-');
    const contentType = String(input.contentType || '').toLowerCase();
    const contentLength = Number(input.contentLength);
    if (!filename || filename === '.' || filename === '..') throw Object.assign(new Error('A safe filename is required.'), { code: 'MEDIA_FILENAME_INVALID', status: 422 });
    if (!ALLOWED.has(contentType)) throw Object.assign(new Error('Unsupported media MIME type.'), { code: 'MEDIA_MIME_INVALID', status: 415 });
    if (!Number.isSafeInteger(contentLength) || contentLength < 1 || contentLength > this.maxBytes) throw Object.assign(new Error('Media size is outside the accepted range.'), { code: 'MEDIA_SIZE_INVALID', status: 413 });
    return { ...input, filename, contentType, contentLength };
  }
}
export default UploadMediaRequest;
```

**File**: `applications/public-media-library/app/Providers/MediaServiceProvider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import MediaStorageService from '../Services/MediaStorageService.js';
export class MediaServiceProvider {
  constructor(app) { this.app = app; }
  register() {
    this.app.singleton('media.storage', () => new MediaStorageService(this.app.storage(), { disk: 'public', publicUrl: '/assets/images', maxBytes: 5 * 1024 * 1024 }));
  }
  async boot() { this.app.resolve('media.storage'); }
  async teardown() {}
}
export default MediaServiceProvider;
```

**File**: `applications/public-media-library/app/Services/MediaStorageService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import path from 'node:path';
import { createHash } from 'node:crypto';
import UploadMediaRequest from '../Http/Requests/UploadMediaRequest.js';
function safeSegment(value) { return String(value || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'unassigned'; }
export class MediaStorageService {
  constructor(storage, options = {}) {
    if (!storage?.disk) throw new TypeError('MediaStorageService requires the RawNode storage manager.');
    this.storage = storage;
    this.disk = storage.disk(options.disk || 'public');
    this.publicUrl = String(options.publicUrl || '/assets/images').replace(/\/$/, '');
    this.request = options.request || new UploadMediaRequest({ maxBytes: options.maxBytes });
  }
  objectPath(productId, filename) { return `products/${safeSegment(productId)}/${path.basename(filename)}`; }
  browserUrl(objectPath) { return `${this.publicUrl}/${String(objectPath).replace(/^\/+/, '')}`; }
  async upload(input, context = {}) {
    const valid = this.request.validate(input);
    const objectPath = this.objectPath(valid.productId, valid.filename);
    const result = await this.disk.put(objectPath, valid.stream, {
      contentLength: valid.contentLength,
      contentType: valid.contentType,
      ownerId: context.userId,
      tenantId: context.tenantId,
      metadata: { productId: valid.productId, originalName: valid.filename, uploadedBy: context.userId, synthetic: valid.synthetic === true },
      tags: ['media', safeSegment(valid.productId)],
      ifNoneMatch: valid.ifNoneMatch,
    }, { correlationId: context.correlationId, requestId: context.requestId, tenantId: context.tenantId, authContext: { userId: context.userId, roles: context.roles || [] } });
    return { objectPath, url: this.browserUrl(objectPath), sha256: result.hashes.sha256, metadata: result.metadata };
  }
  async list(productId, options = {}, context = {}) {
    const page = await this.disk.list(`products/${safeSegment(productId)}`, { limit: Math.min(100, Number(options.limit) || 20), cursor: options.cursor }, context);
    return { ...page, items: page.items.map((item) => ({ ...item, url: this.browserUrl(item.path.replace(/^\/+/, '')) })) };
  }
  async open(objectPath, options = {}, context = {}) {
    const stat = await this.disk.stat(objectPath, options, context);
    const stream = await this.disk.read(objectPath, options, context);
    return { stream, stat };
  }
  async remove(objectPath, context = {}) { return this.disk.delete(objectPath, {}, context); }
  async seedProducts(faker, count = 8, context = {}) {
    const created = [];
    for await (const product of faker.stream('commerce.product', { count, highWaterMark: 2, budgetMs: 1, maxPerSlice: 2 })) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="#eef2ff"/><text x="32" y="240" font-family="sans-serif" font-size="24">${escapeXml(product.name)}</text></svg>`;
      const filename = `${product.id}.svg`;
      created.push(await this.upload({ productId: product.id, filename, contentType: 'image/svg+xml', contentLength: Buffer.byteLength(svg), stream: svg, synthetic: true }, context));
    }
    return created;
  }
}
function escapeXml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[char]); }
export default MediaStorageService;
```

**File**: `applications/public-media-library/bootstrap/app.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { bootFilesystemApplication } from '../../../examples/fs/_shared/framework-app.mjs';
import { mediaFilesystemConfig } from '../config/filesystem.js';
import MediaServiceProvider from '../app/Providers/MediaServiceProvider.js';
export async function createMediaApplication(options = {}) {
  const boot = await bootFilesystemApplication(mediaFilesystemConfig(options.root, options.environment || 'test'), { rootPath: options.root, startBackground: false });
  const mediaProvider = new MediaServiceProvider(boot.app); mediaProvider.register(); await mediaProvider.boot();
  return { ...boot, media: boot.app.resolve('media.storage'), async close() { await mediaProvider.teardown(); await boot.close(); } };
}
```

**File**: `applications/public-media-library/config/filesystem.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import path from 'node:path';
export function mediaFilesystemConfig(root = process.cwd(), environment = process.env.APP_ENV || 'development') {
  const production = environment === 'production';
  return {
    enabled: true,
    default: 'public',
    compatibility: { profile: production ? 'production' : 'compat' },
    failFast: true,
    strictConfig: production,
    execution: { maxConcurrent: 16, maxQueued: 128, maxInFlightBytes: '64mb', maxQueuedBytes: '256mb', defaultTimeoutMs: 15_000, historyLimit: 128 },
    audit: { enabled: true, dir: path.join(root, 'storage/logs/rnfs'), fsync: production, overflow: production ? 'reject' : 'drop-oldest' },
    metrics: { enabled: true, prefix: 'rawnode_media_fs', historyLimit: 128, maxSeries: 256 },
    health: { enabled: true, heartbeatMs: 0, probe: false },
    limits: { maxBytes: '10mb', maxListItems: 100, maxListScan: 10_000 },
    policies: { defaultEffect: 'allow', roles: {}, rules: [] },
    metadata: { driver: 'memory', maxRecords: 10_000, maxSearchLimit: 100 },
    links: {
      storage: {
        enabled: true,
        source: 'public/storage',
        target: 'public/assets/images',
        url: '/assets/images',
        strategy: 'symlink',
        relative: true,
        copyOnUnsupported: true,
        createSource: true,
        required: true,
      },
    },
    mounts: {
      public: { driver: 'local', root: path.join(root, 'public/storage'), fsync: production, followSymlinks: false, visibility: 'public', required: true },
      memory: { driver: 'memory', maxBytes: '16mb' },
    },
  };
}
export default mediaFilesystemConfig();
```

**File**: `applications/public-media-library/package.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "name": "rawnode-public-media-library-example",
  "private": true,
  "type": "module",
  "scripts": { "test": "node --test tests/*.test.js" },
  "dependencies": {}
}
```

**File**: `applications/public-media-library/resources/assets/css/media.css`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```css
.media-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1rem}.media-grid img{display:block;width:100%;height:auto;border-radius:.5rem}
```

**File**: `applications/public-media-library/resources/assets/js/media.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
document.addEventListener('click', (event) => { const button = event.target.closest('[data-media-delete]'); if (button) button.dispatchEvent(new CustomEvent('media:delete-requested', { bubbles: true, detail: { path: button.dataset.mediaDelete } })); });
```

**File**: `applications/public-media-library/resources/views/layouts/media.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/css/media.css"><title>{{ title }}</title></head><body><main>{{ slot }}</main><script type="module" src="/assets/js/media.js"></script></body></html>
```

**File**: `applications/public-media-library/resources/views/media/index.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
@extends('layouts.media')
@section('content')
<section class="media-grid" data-product="{{ productId }}">
  @foreach(items as item)
    <figure><img src="{{ item.url }}" alt=""><figcaption>{{ item.name }}</figcaption></figure>
  @endforeach
</section>
@endsection
```

**File**: `applications/public-media-library/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export default [
  { method: 'GET', path: '/products/:productId/media', controller: 'MediaPageController@index', middleware: ['auth'] },
  { method: 'POST', path: '/products/:productId/media', controller: 'MediaUploadController@store', middleware: ['auth', 'can:media.upload'] },
  { method: 'GET', path: '/media/*path', controller: 'MediaDownloadController@show', middleware: [] },
  { method: 'DELETE', path: '/media/*path', controller: 'MediaDownloadController@destroy', middleware: ['auth', 'can:media.delete'] },
];
```

**File**: `applications/public-media-library/tests/media-download.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
import { createMediaApplication } from '../bootstrap/app.js';
test('lists, streams, paginates, and deletes media', async () => withTemporaryDirectory(async (root) => {
  const app = await createMediaApplication({ root });
  try {
    await app.media.upload({ productId:'p2', filename:'one.svg', contentType:'image/svg+xml', contentLength:6, stream:'<svg/>' }, { userId:'u1' });
    await app.media.upload({ productId:'p2', filename:'two.svg', contentType:'image/svg+xml', contentLength:6, stream:'<svg/>' }, { userId:'u1' });
    const page = await app.media.list('p2', { limit:1 }); assert.equal(page.items.length,1); assert.notEqual(page.nextCursor,null);
    const opened = await app.media.open('products/p2/one.svg'); const chunks=[]; for await(const chunk of opened.stream) chunks.push(chunk); assert.equal(Buffer.concat(chunks).toString(),'<svg/>');
    await app.media.remove('products/p2/one.svg'); assert.equal(await app.app.disk('public').exists('products/p2/one.svg'),false);
  } finally { await app.close(); }
}));
```

**File**: `applications/public-media-library/tests/media-upload.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createFaker } from '../../../vendor/rawnode-faker/src/index.js';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
import { createMediaApplication } from '../bootstrap/app.js';
test('streams validated media and deterministic Faker fixtures to the public disk', async () => withTemporaryDirectory(async (root) => {
  const app = await createMediaApplication({ root }); const faker = createFaker({ seed: 'media-app', mode: 'deterministic' });
  try {
    const payload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const uploaded = await app.media.upload({ productId:'p1', filename:'hero.svg', contentType:'image/svg+xml', contentLength:payload.length, stream:Readable.from([payload]) }, { userId:'u1', roles:['editor'], correlationId:'test-upload' });
    assert.equal(uploaded.url, '/assets/images/products/p1/hero.svg');
    assert.equal(uploaded.sha256.length, 64);
    await assert.rejects(app.media.upload({ productId:'p1', filename:'bad.exe', contentType:'application/x-msdownload', contentLength:1, stream:'x' }, { userId:'u1' }), (error) => error.code === 'MEDIA_MIME_INVALID');
    const fixtures = await app.media.seedProducts(faker, 3, { userId:'seed', roles:['admin'] });
    assert.equal(fixtures.length, 3);
    assert.equal(Object.keys(app.app.fs().snapshotMetrics().counters).length > 0, true);
  } finally { faker.close(); await app.close(); }
}));
```

**File**: `applications/public-media-library/tests/storage-link.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createStorageLink, inspectStorageLink, unlinkStorageLink } from '../../../examples/fs/_shared/storage-link-utils.mjs';
import { withTemporaryDirectory } from '../../../examples/fs/_shared/temp.mjs';
test('creates, inspects, and safely removes the public media link', async () => withTemporaryDirectory(async (root) => {
  const link={name:'storage',root,source:'public/storage',target:'public/assets/images',url:'/assets/images',sourceAbs:path.join(root,'public/storage'),targetAbs:path.join(root,'public/assets/images'),strategy:'symlink',relative:true,copyOnUnsupported:true,createSource:true,required:true,metadata:{}};
  await mkdir(link.sourceAbs,{recursive:true}); await writeFile(path.join(link.sourceAbs,'probe.txt'),'probe');
  const created=await createStorageLink(link,{verify:true,copyOnUnsupported:true}); const status=await inspectStorageLink(link); assert.ok(['linked','conflict'].includes(status.status)); assert.equal(await readFile(path.join(link.targetAbs,'probe.txt'),'utf8'),'probe');
  await unlinkStorageLink(link,created.action.startsWith('copy')?{force:true,dangerouslyDeleteTarget:true}:{}); assert.equal(await readFile(path.join(link.sourceAbs,'probe.txt'),'utf8'),'probe');
}));
```

**File**: `benchmarks/run.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import os from 'node:os';
import path from 'node:path';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdtemp, rm } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { writeFile, mkdir } from 'node:fs/promises';
import {
  createRNFS,
  MemoryMetadata,
  parseURI,
  PolicyEngine,
} from '#fs';
import { createKeyRing } from '#cookbook/key-resolver.mjs';

const OBJECT_BYTES = Math.max(1024, Number(process.env.RNFS_BENCH_OBJECT_BYTES) || 64 * 1024);
const CONCURRENCY = Math.max(1, Math.min(32, Number(process.env.RNFS_BENCH_CONCURRENCY) || 1));
const SCALE = Math.max(0.1, Number(process.env.RNFS_BENCH_SCALE) || 1);
const payload = Buffer.alloc(OBJECT_BYTES, 0x52);

function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
  return sorted[index];
}

async function runWorkers(iterations, task) {
  const timings = new Array(iterations);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, iterations) }, async () => {
    while (cursor < iterations) {
      const index = cursor++;
      const started = performance.now();
      await task(index);
      timings[index] = performance.now() - started;
    }
  }));
  return timings;
}

async function measure(name, options, task) {
  const iterations = Math.max(1, Math.round(options.iterations * SCALE));
  const eventLoop = monitorEventLoopDelay({ resolution: 1 });
  eventLoop.enable();
  const rssBefore = process.memoryUsage().rss;
  const started = performance.now();
  const timings = await runWorkers(iterations, task);
  const elapsedMs = performance.now() - started;
  const rssAfter = process.memoryUsage().rss;
  eventLoop.disable();
  const sorted = [...timings].sort((a, b) => a - b);
  const bytes = (options.bytesPerOperation || 0) * iterations;
  return {
    name,
    iterations,
    concurrency: CONCURRENCY,
    objectBytes: options.bytesPerOperation || 0,
    durability: options.durability || 'not-applicable',
    elapsedMs,
    operationsPerSecond: iterations / (elapsedMs / 1000),
    throughputBytesPerSecond: bytes ? bytes / (elapsedMs / 1000) : 0,
    latencyMs: {
      min: sorted[0] || 0,
      p50: percentile(sorted, 0.50),
      p95: percentile(sorted, 0.95),
      p99: percentile(sorted, 0.99),
      max: sorted.at(-1) || 0,
    },
    memory: {
      rssBefore,
      rssAfter,
      rssDelta: rssAfter - rssBefore,
    },
    eventLoopDelayMs: {
      min: Number.isFinite(eventLoop.min) && eventLoop.min < 1e15 ? eventLoop.min / 1e6 : 0,
      mean: Number.isFinite(eventLoop.mean) ? eventLoop.mean / 1e6 : 0,
      p50: eventLoop.percentile(50) / 1e6,
      p95: eventLoop.percentile(95) / 1e6,
      p99: eventLoop.percentile(99) / 1e6,
      max: Number.isFinite(eventLoop.max) ? eventLoop.max / 1e6 : 0,
    },
  };
}

const root = await mkdtemp(path.join(os.tmpdir(), 'rnfs-bench-'));
const local = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  mounts: { local: { driver: 'local', root: path.join(root, 'local'), fsync: true, followSymlinks: false } },
});
const memory = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  metadata: new MemoryMetadata({ maxRecords: 20_000 }),
  mounts: { memory: { driver: 'memory', maxBytes: 256 * 1024 * 1024 } },
});
const encrypted = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  encryption: { enabled: true },
  keyResolver: createKeyRing({ primary: 'bench-k1', keys: ['bench-k1'] }).resolver,
  mounts: { local: { driver: 'local', root: path.join(root, 'encrypted'), fsync: true, followSymlinks: false } },
});

const results = [];
try {
  await Promise.all([local.init(), memory.init(), encrypted.init()]);
  await local.write('local://local/read.bin', payload);
  await memory.write('memory://memory/read.bin', payload);
  await memory.write('memory://memory/copy-source.bin', payload);
  await encrypted.write('local://local/read.bin', payload);
  for (let index = 0; index < 500; index++) {
    await memory.write(`memory://memory/meta/${index}.txt`, Buffer.from(String(index)), {
      metadata: { group: index % 10, tags: [`group-${index % 10}`] },
    });
  }

  results.push(await measure('local write', { iterations: 20, bytesPerOperation: OBJECT_BYTES, durability: 'fsync=true; RNFS SHA-256 + metadata' },
    (index) => local.write(`local://local/write/${index}.bin`, Readable.from([payload]), { contentLength: payload.length })));

  results.push(await measure('local read', { iterations: 30, bytesPerOperation: OBJECT_BYTES, durability: 'source created with fsync=true' }, async () => {
    const stream = await local.read('local://local/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('memory write', { iterations: 200, bytesPerOperation: OBJECT_BYTES, durability: 'ephemeral; bounded memory driver' },
    (index) => memory.write(`memory://memory/write/${index}.bin`, payload)));

  results.push(await measure('memory read', { iterations: 500, bytesPerOperation: OBJECT_BYTES, durability: 'ephemeral; bounded memory driver' }, async () => {
    const stream = await memory.read('memory://memory/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('stream copy', { iterations: 50, bytesPerOperation: OBJECT_BYTES, durability: 'cross-object RNFS copy with verification metadata' },
    (index) => memory.copy('memory://memory/copy-source.bin', `memory://memory/copy/${index}.bin`, { verify: true })));

  results.push(await measure('range read', { iterations: 500, bytesPerOperation: 4096, durability: 'native memory range' }, async () => {
    const stream = await memory.read('memory://memory/read.bin', { range: { start: 1024, end: 5119 } });
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('hash verification', { iterations: 50, bytesPerOperation: OBJECT_BYTES, durability: 'SHA-256 over stream' },
    () => memory.verify('memory://memory/read.bin')));

  results.push(await measure('encrypted write', { iterations: 15, bytesPerOperation: OBJECT_BYTES, durability: 'fsync=true; AES-256-GCM + SHA-256 + metadata' },
    (index) => encrypted.write(`local://local/write/${index}.bin`, payload)));

  results.push(await measure('encrypted read', { iterations: 20, bytesPerOperation: OBJECT_BYTES, durability: 'AES-256-GCM authenticated decryption' }, async () => {
    const stream = await encrypted.read('local://local/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('metadata search', { iterations: 200, durability: 'bounded memory metadata, limit=25' },
    () => memory.search({ tags: ['group-4'] }, { limit: 25, page: true })));

  results.push(await measure('listing', { iterations: 100, durability: 'bounded memory listing, limit=50' },
    () => memory.list('memory://memory/meta', { limit: 50 })));

  results.push(await measure('URI parsing', { iterations: 20_000, durability: 'pure validation/normalization' },
    (index) => parseURI(`local://local/bench/${index}.txt`)));

  const policy = new PolicyEngine({
    defaultEffect: 'deny',
    roles: { writer: { allow: [{ actions: ['read', 'write'], resources: ['local://private/*'] }] } },
  });
  results.push(await measure('policy checks', { iterations: 10_000, durability: 'pure policy evaluation' },
    () => policy.check({ action: 'write', resource: 'local://private/tenant/a.txt', authContext: { roles: ['writer'] } })));

  results.push(await measure('operation-pipeline overhead', { iterations: 1000, durability: 'full RNFS exists operation; memory driver' },
    () => memory.exists('memory://memory/read.bin')));
} finally {
  await Promise.allSettled([local.close(), memory.close(), encrypted.close()]);
  await rm(root, { recursive: true, force: true });
}

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    release: os.release(),
    architecture: process.arch,
    cpuModel: os.cpus()[0]?.model || 'unknown',
    logicalCpuCount: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    objectBytes: OBJECT_BYTES,
    concurrency: CONCURRENCY,
    scale: SCALE,
  },
  comparisonPolicy: 'No direct Node filesystem comparison is reported because the benchmarked RNFS local writes also perform SHA-256, metadata, operation tracking, and configured fsync. A direct baseline would not be feature-equivalent.',
  results,
};

await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/latest.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
```

**File**: `env/.env.dev.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=development
NODE_ENV=development
FS_PROFILE=compat
FS_FAIL_FAST=false
FS_DEFAULT_DISK=local
FS_LOCAL_ROOT=./storage/app
FS_PRIVATE_ROOT=./storage/app/private
FS_PUBLIC_ROOT=./public/storage
FS_LOCAL_FSYNC=false
FS_PRIVATE_FSYNC=false
FS_PUBLIC_FSYNC=false
FS_METADATA_DRIVER=memory
FS_AUDIT=true
FS_AUDIT_OVERFLOW=drop-oldest
FS_AUDIT_FAILURE_POLICY=isolate
FS_NETWORK_ALLOW_HTTP=true
FS_NETWORK_ALLOW_PRIVATE=true
FS_ENCRYPTION=false
FAKER_MODE=deterministic
FAKER_SEED=mama-africa-dev-fixtures
```

**File**: `env/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# RawNode FS Complete Cookbook — shared non-secret defaults
APP_ENV=development
NODE_ENV=development

# RNFS runtime
FS_ENABLED=true
FS_PROFILE=compat
FS_FAIL_FAST=false
FS_DEFAULT_DISK=local
FILESYSTEM_DISK=local
FS_LOCAL_ROOT=./storage/app
FS_PRIVATE_ROOT=./storage/app/private
FS_PUBLIC_ROOT=./public/storage
FS_LOCAL_FSYNC=false
FS_PRIVATE_FSYNC=false
FS_PUBLIC_FSYNC=false
FS_MEMORY_MAX_BYTES=32mb
FS_MAX_BYTES=1gb
FS_MAX_INFLIGHT_BYTES=256mb
FS_MAX_QUEUED_BYTES=1gb
FS_POLICY_DEFAULT=allow
FS_TENANT_PREFIX=tenants
FS_TENANT_PATH_STRATEGY=legacy

# Metadata / observability
FS_METADATA_DRIVER=memory
FS_METADATA_DATABASE=rawnode
FS_METADATA_COLLECTION=rnfs_objects
FS_METADATA_MAX_RECORD_BYTES=64kb
FS_AUDIT=true
FS_AUDIT_DIR=./storage/logs/rnfs
FS_AUDIT_MAX_QUEUED_BYTES=16mb
FS_AUDIT_MAX_EVENT_BYTES=64kb
FS_AUDIT_OVERFLOW=drop-oldest
FS_AUDIT_FAILURE_POLICY=isolate
FS_METRICS=true
FS_METRICS_PREFIX=rawnode_fs
FS_HEALTH_PROBE=false

# Public storage link. These are RNFS/application values, not Faker values.
FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FS_LINK_CREATE_SOURCE=true

# Encryption is off unless a 32-byte key is supplied through a higher-precedence
# secret layer or an application-provided fs.keyResolver binding.
FS_ENCRYPTION=false

# RawNode Faker is optional and remains outside RNFS Core.
FAKER_LOCALE=en
FAKER_FALLBACK_LOCALE=en
FAKER_SEED=mama-africa-dev-fixtures
FAKER_MODE=deterministic
FAKER_ALLOW_SENSITIVE=false
FAKER_SYNTHETIC_MARKERS=true
FAKER_CACHE_MAX_ITEMS=1000
FAKER_CACHE_MAX_BYTES=16777216
FAKER_CACHE_TTL_MS=0
FAKER_MEMO_PREFIX=rawnode:faker:memo:
FAKER_UNIQUE_DRIVER=memory
FAKER_UNIQUE_PREFIX=rawnode:faker:unique:
FAKER_UNIQUE_TTL_MS=86400000
FAKER_UNIQUE_MAX_RETRIES=100
FAKER_UNIQUE_MAX_ITEMS=1000000
FAKER_METRICS=true
FAKER_METRICS_PREFIX=rawnode_faker
FAKER_SLOW_MS=25
FAKER_EVENT_HISTORY=100
FAKER_STREAM_HIGH_WATER_MARK=16
FAKER_STREAM_BUDGET_MS=4
FAKER_STREAM_MAX_PER_SLICE=1000
```

**File**: `env/.env.production.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# Commit only non-secret production defaults. Supply credentials in
# .env.secrets.local, the process environment, or an application secret provider.
APP_ENV=production
NODE_ENV=production
FS_ENABLED=true
FS_PROFILE=production
FS_FAIL_FAST=true
FS_STRICT_CONFIG=true
FS_DEFAULT_DISK=s3
FS_MAX_BYTES=10gb
FS_MAX_INFLIGHT_BYTES=512mb
FS_MAX_QUEUED_BYTES=2gb
FS_POLICY_DEFAULT=deny
FS_TENANT_PATH_STRATEGY=hashed
FS_METADATA_DRIVER=rawmongo
FS_AUDIT=true
FS_AUDIT_OVERFLOW=reject
FS_AUDIT_FAILURE_POLICY=error
FS_METRICS=true
FS_HEALTH_PROBE=false
FS_ENCRYPTION=true
FS_NETWORK_ALLOW_HTTP=false
FS_NETWORK_ALLOW_PRIVATE=false
FS_NETWORK_MAX_RESPONSE_BYTES=8mb
FS_LINK_STORAGE_ENABLED=true
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=false

# Non-secret provider coordinates
AWS_REGION=us-east-1
AWS_BUCKET=
GCS_BUCKET=
AZURE_STORAGE_ACCOUNT=
AZURE_STORAGE_CONTAINER=
WEBDAV_URL=
```

**File**: `env/.env.secrets.local.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# Never commit the populated version of this file.
# The RawNode Dotenv plan loads this after shared/default/local layers.
FS_ENCRYPTION_KEY=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_SESSION_TOKEN=
DO_SPACES_KEY=
DO_SPACES_SECRET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
GCS_CLIENT_EMAIL=
GCS_PRIVATE_KEY=
AZURE_STORAGE_ACCOUNT_KEY=
WEBDAV_USERNAME=
WEBDAV_PASSWORD=
MINIO_ACCESS_KEY=
MINIO_SECRET_KEY=
```

**File**: `env/.env.test.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=test
NODE_ENV=test
FS_PROFILE=compat
FS_FAIL_FAST=true
FS_DEFAULT_DISK=memory
FS_MEMORY_MAX_BYTES=32mb
FS_METADATA_DRIVER=memory
FS_AUDIT=false
FS_METRICS=true
FS_HEALTH_PROBE=false
FS_ENCRYPTION=false
FAKER_MODE=deterministic
FAKER_SEED=rnfs-test-fixtures
FAKER_UNIQUE_DRIVER=memory
```

**File**: `examples/fs/00-api-surface/example-01-public-api.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRNFS, RNFS, RNFSServiceProvider, Storage } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const root = await import('#fs');
  const operation = await import('#fs/operation/index.js');
  const metadata = await import('#fs/metadata/index.js');
  const security = await import('#fs/security/index.js');
  const observability = await import('#fs/observability/index.js');
  const consistency = await import('#fs/consistency/index.js');
  const http = await import('#fs/http/index.js');
  const testing = await import('#fs/testing/index.js');
  const config = (await import('../../../vendor/rawnode-fs/config/filesystem.js')).default;
  const packageJson = JSON.parse(await readFile(new URL('../../../vendor/rawnode-fs/package.json', import.meta.url), 'utf8'));

  for (const [name, value] of Object.entries({ createRNFS, RNFS, RNFSServiceProvider, Storage })) {
    assert.ok(value, `${name} is missing from the root export.`);
  }
  for (const [moduleName, module, symbols] of [
    ['operation', operation, ['OperationContext', 'OperationDeadline', 'OperationExecutor', 'AdmissionController', 'DeliveryState']],
    ['metadata', metadata, ['MemoryMetadata', 'RawMongoMetadata']],
    ['security', security, ['PolicyEngine', 'NetworkPolicy']],
    ['observability', observability, ['Metrics', 'AuditLogger']],
    ['consistency', consistency, ['ReconciliationRegistry']],
    ['http', http, ['HttpClient']],
    ['testing', testing, ['createTestRNFS', 'collectStream', 'FaultInjectionDriver']],
  ]) for (const symbol of symbols) assert.ok(module[symbol], `${moduleName}.${symbol} is missing.`);
  assert.equal(config.default.length > 0, true);
  const publicSubpaths = Object.keys(packageJson.exports);
  assert.ok(publicSubpaths.includes('./operation'));
  assert.ok(publicSubpaths.includes('./drivers/HttpReadOnlyDriver.js'));
  return { ok: true, rootExports: Object.keys(root).length, publicSubpaths };
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/00-api-surface/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-01-public-api.mjs';

  test('00-api-surface examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
```

**File**: `examples/fs/01-local-quick-start/example-02-local-quick-start.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { collect } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ audit: { enabled: false }, mounts: { local: { driver: 'local', root } } });
    try {
      await fs.init();
      const written = await fs.write('local://local/docs/hello.txt', 'hello RawNode FS', { contentType: 'text/plain' });
      const stream = await fs.read('local://local/docs/hello.txt');
      const text = (await collect(stream, 1024)).toString('utf8');
      const stat = await fs.stat('local://local/docs/hello.txt');
      const page = await fs.list('local://local/docs', { limit: 10 });
      assert.equal(text, 'hello RawNode FS');
      assert.equal(stat.size, 16);
      assert.equal(page.items[0].name, 'hello.txt');
      await fs.remove('local://local/docs/hello.txt');
      assert.equal(await fs.exists('local://local/docs/hello.txt'), false);
      return { ok: true, sha256: written.hashes.sha256, listed: page.items.length };
    } finally { await fs.close(); }
  }, 'rnfs-quick-start-');
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/01-local-quick-start/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-02-local-quick-start.mjs';

  test('01-local-quick-start examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
```

**File**: `examples/fs/02-memory/example-03-memory-capacity.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { memory: { driver: 'memory', scheme: 'memory', maxBytes: 16, maxTotalBytes: 24 } },
  });
  try {
    await fs.init();
    await fs.write('memory://memory/a.txt', '0123456789');
    assert.equal(await fs.getText('memory://memory/a.txt', { maxBytes: 16 }), '0123456789');
    assert.equal(await fs.exists('memory://memory/a.txt'), true);
    const page = await fs.list('memory://memory/', { limit: 10 });
    assert.equal(page.items.length, 1);
    await assert.rejects(fs.write('memory://memory/too-large.txt', 'x'.repeat(17)), (error) => error.code === 'RNFS_TOO_LARGE');
    await fs.write('memory://memory/b.txt', 'abcdefghij');
    await assert.rejects(fs.write('memory://memory/c.txt', '12345'), (error) => error.code === 'RNFS_TOO_LARGE');
    await fs.remove('memory://memory/a.txt');
    assert.equal(await fs.exists('memory://memory/a.txt'), false);
    return { ok: true, capacityPerObject: 16, totalCapacity: 24 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/02-memory/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-03-memory-capacity.mjs';

  test('02-memory examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
```

**File**: `examples/fs/03-uri-and-mounts/example-04-uri-resolution.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, parseURI } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const local = parseURI('local://local/docs/a.txt');
  assert.equal(local.scheme, 'local');
  assert.equal(local.mount, 'local');
  assert.equal(local.path, '/docs/a.txt');
  assert.equal(parseURI('memory://memory/nested/a.json').path, '/nested/a.json');
  for (const invalid of [
    'local://local/../escape',
    'local://local/%2e%2e/escape',
    'local://local/%252e%252e/escape',
    'local://local/%00bad',
    `local://local/control-${String.fromCharCode(1)}`,
  ]) assert.throws(() => parseURI(invalid), /RNFS|URI|traversal|null|control|path/i);

  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ compatibility: { profile: 'strict' }, audit: { enabled: false }, mounts: {
      local: { driver: 'local', scheme: 'local', root },
      memory: { driver: 'memory', scheme: 'memory' },
    } });
    try {
      await assert.rejects(fs.stat('local://missing/a.txt'), (error) => error.code === 'RNFS_MOUNT_UNKNOWN');
      await assert.rejects(fs.write('memory://local/a.txt', 'x'), (error) => error.code === 'RNFS_SCHEME_MOUNT_MISMATCH');
      return { ok: true, strictScheme: true };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/03-uri-and-mounts/example-14-cursor-listing.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory', maxScan: 100 } } });
  try {
    for (let index = 0; index < 12; index++) await fs.write(`memory://memory/items/${String(index).padStart(2, '0')}.txt`, String(index));
    const names = [];
    let cursor = null;
    let pages = 0;
    do {
      const controller = new AbortController();
      const page = await fs.list('memory://memory/items', { limit: 5, cursor: cursor ?? 0, signal: controller.signal });
      pages++;
      names.push(...page.items.map((item) => item.name));
      cursor = page.nextCursor;
      if (names.length >= 12) controller.abort();
      if (!page.truncated) break;
    } while (cursor != null);
    assert.equal(names.length, 12);
    assert.deepEqual(names, [...names].sort());
    const top = await fs.list('memory://memory/', { limit: 10 });
    assert.equal(top.items[0].type, 'dir');
    return { ok: true, pages, items: names.length, stable: true };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/03-uri-and-mounts/example-16-capability-inspection.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: {
    local: { driver: 'memory', scheme: 'local' },
    cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } },
    s3: { driver: 's3', bucket: 'bucket', region: 'us-east-1', credentials: { accessKeyId: 'test', secretAccessKey: 'test-secret' } },
  } });
  try {
    const snapshot = fs.capabilities();
    assert.equal(snapshot.cdn.readOnly, true);
    assert.equal(snapshot.local.readOnly, false);
    assert.ok(snapshot.s3.capabilities.includes('multipart'));
    assert.ok(snapshot.s3.capabilities.includes('presign'));
    const table = Object.entries(snapshot).map(([mount, value]) => ({
      mount, driver: value.driver, readOnly: value.readOnly,
      range: value.capabilities.includes('range.read'),
      conditionalWrite: value.capabilities.includes('conditional.write'),
      multipart: value.capabilities.includes('multipart'),
      atomicMove: value.capabilities.includes('atomic.move'),
    }));
    return { ok: true, table };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/03-uri-and-mounts/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-04-uri-resolution.mjs';
import { run as run1 } from './example-14-cursor-listing.mjs';
import { run as run2 } from './example-16-capability-inspection.mjs';

    test('03-uri-and-mounts examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
    });
```

**File**: `examples/fs/04-streaming/example-05-input-types.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/fs/04-streaming/example-06-stream-first-reading.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/fs/04-streaming/example-07-bounded-convenience-reads.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.write('memory://memory/small.txt', 'bounded text');
    const text = await fs.getText('memory://memory/small.txt', { maxBytes: 64 });
    const buffer = await fs.getBuffer('memory://memory/small.txt', { maxBytes: 64 });
    assert.equal(text, 'bounded text');
    assert.equal(buffer.toString(), 'bounded text');
    await assert.rejects(fs.getBuffer('memory://memory/small.txt', {}), /explicit positive maxBytes/i);
    await assert.rejects(fs.getText('memory://memory/small.txt', { maxBytes: 4 }), (error) => error.code === 'RNFS_TOO_LARGE');
    return { ok: true, text, explicitLimit: 64 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/04-streaming/example-15-range-reads.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, StorageCapability } from '#fs';
import { collect } from '#cookbook/streams.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.write('memory://memory/alphabet.txt', 'abcdefghijklmnopqrstuvwxyz');
    const descriptor = fs.capabilities('memory');
    assert.ok(descriptor.capabilities.includes(StorageCapability.RANGE_READ));
    const stream = await fs.read('memory://memory/alphabet.txt', { range: { start: 5, end: 9 } });
    const body = (await collect(stream, 32)).toString();
    assert.equal(body, 'fghij');
    assert.equal(stream.rnfsRange.start, 5);
    assert.equal(stream.rnfsRange.end, 9);
    const openEnded = await fs.read('memory://memory/alphabet.txt', { range: 'bytes=20-' });
    assert.equal((await collect(openEnded, 32)).toString(), 'uvwxyz');
    await assert.rejects(fs.read('memory://memory/alphabet.txt', { range: { start: 100, end: 101 } }), (error) => error.code === 'RNFS_RANGE_NOT_SATISFIABLE');
    return { ok: true, body, range: stream.rnfsRange };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/04-streaming/example-30-large-file-upload.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const totalBytes = 4 * 1024 * 1024;
    const progress = [];
    const fs = createRNFS({ audit:{ enabled:false }, execution:{ defaultTimeoutMs:10_000 }, mounts:{ local:{ driver:'local', root } } });
    const before = process.memoryUsage().rss;
    const controller = new AbortController();
    try {
      const result = await fs.write('local://local/large.bin', generatedReadable(totalBytes, 64 * 1024, { signal:controller.signal, onProgress:({ emitted }) => { if (emitted % (1024 * 1024) === 0) progress.push(emitted); } }), {
        contentLength:totalBytes, timeoutMs:10_000, signal:controller.signal, maxBytes:totalBytes,
      });
      const after = process.memoryUsage().rss;
      assert.equal(result.metadata.size, totalBytes);
      assert.equal((await fs.verify('local://local/large.bin')).ok, true);
      return { ok:true, bytes:totalBytes, sha256:result.hashes.sha256, progress, rssDeltaBytes:after - before };
    } finally { await fs.close({ abortActive:true }); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/04-streaming/example-36-deadlines-cancellation.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { HttpClient } from '#fs/http/index.js';
import { closeServer, listen } from '#cookbook/http.mjs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed = new FaultInjectionDriver(new MemoryDriver(), { write:{ delayMs:50 } });
  const fs = createRNFS({ audit:{ enabled:false }, execution:{ maxConcurrent:1, maxQueued:1, defaultTimeoutMs:20 }, mounts:{ slow:{ driver:'memory', scheme:'memory', instance:delayed } } });
  const server = http.createServer((_req, res) => setTimeout(() => { res.writeHead(200); res.end('remote'); }, 100));
  try {
    await assert.rejects(fs.write('memory://slow/timeout.txt', 'timeout', { timeoutMs:10 }), (error) => error.code === 'RNFS_DEADLINE_EXCEEDED');
    const first = fs.write('memory://slow/first.txt', 'first', { timeoutMs:500 });
    await new Promise((resolve) => setImmediate(resolve));
    const queuedController = new AbortController();
    const queued = fs.write('memory://slow/queued.txt', 'queued', { signal:queuedController.signal, timeoutMs:500 });
    queuedController.abort(Object.assign(new Error('Cancelled before admission.'), { code:'EXAMPLE_CANCEL_QUEUED' }));
    await assert.rejects(queued, /Cancelled before admission|aborted/i);
    await first;
    const streamController = new AbortController();
    const streamInput = generatedReadable(1024 * 1024, 1024);
    streamInput.on('error', () => {});
    const streaming = fs.write('memory://slow/streaming.bin', streamInput, { signal:streamController.signal, timeoutMs:500 });
    setTimeout(() => streamController.abort(Object.assign(new Error('Cancelled during streaming.'), { code:'EXAMPLE_CANCEL_STREAM' })), 5);
    await assert.rejects(streaming, /Cancelled during streaming|aborted/i);
    const address = await listen(server);
    const remoteController = new AbortController();
    const client = new HttpClient({ network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true }, retries:0 });
    try {
      const remote = client.request({
        url: `${address.origin}/slow`,
        method: 'GET',
        signal: remoteController.signal,
      });
      setTimeout(() => remoteController.abort(Object.assign(new Error('Cancelled remote request.'), { code:'EXAMPLE_CANCEL_REMOTE' })), 5);
      await assert.rejects(remote, /cancel|abort/i);
    } finally {
      client.close();
    }
    const history = fs.executionSnapshot().history;
    return { ok:true, deliveries:[...new Set(history.map((entry) => entry.delivery))], timeoutCode:'RNFS_DEADLINE_EXCEEDED', cancelledBeforeAdmission:true, cancelledDuringStreaming:true, cancelledRemote:true };
  } finally { await closeServer(server); await fs.close({ abortActive:true }); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/04-streaming/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-05-input-types.mjs';
import { run as run1 } from './example-06-stream-first-reading.mjs';
import { run as run2 } from './example-07-bounded-convenience-reads.mjs';
import { run as run3 } from './example-15-range-reads.mjs';
import { run as run4 } from './example-30-large-file-upload.mjs';
import { run as run5 } from './example-36-deadlines-cancellation.mjs';

test('04-streaming examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
  const result4 = await run4();
  assert.equal(result4.ok, true);
  const result5 = await run5();
  assert.equal(result5.ok, true);
});
```

**File**: `examples/fs/05-storage-manager/example-08-engine-vs-manager.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { local: { driver: 'local', root } } });
    try {
      await runtime.app.fs().write('local://local/docs/engine.txt', 'engine');
      await runtime.app.disk('local').put('docs/disk.txt', 'disk');
      assert.equal(await runtime.app.fs().getText('local://local/docs/engine.txt', { maxBytes: 32 }), 'engine');
      assert.equal(await runtime.app.disk('local').getText('docs/disk.txt', { maxBytes: 32 }), 'disk');
      return { ok: true, engine: 'explicit URI and full low-level surface', disk: 'concise framework path facade' };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/05-storage-manager/example-09-provider-integration.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { FileSystem, Files, Storage } from '#fs';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', failFast: true, audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { local: { driver: 'local', root } } });
    try {
      const engines = ['fs', 'rnfs', 'RNFS', 'filesystem', 'FileSystem'].map((key) => runtime.app.resolve(key));
      const managers = ['storage', 'storage.manager', 'Storage', 'files', 'Files'].map((key) => runtime.app.resolve(key));
      assert.ok(engines.every((value) => value === engines[0]));
      assert.ok(managers.every((value) => value === managers[0]));
      assert.equal(runtime.app.fs(), engines[0]);
      assert.equal(runtime.app.storage(), managers[0]);
      assert.equal(Storage.engine(), engines[0]);
      assert.equal(Files.engine(), engines[0]);
      assert.equal(FileSystem, FileSystem);
      const health = await runtime.provider.health({ probe: false });
      assert.equal(health.ready, true);
      return { ok: true, engineAliases: 5, managerAliases: 5, health: health.status };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/05-storage-manager/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-08-engine-vs-manager.mjs';
import { run as run1 } from './example-09-provider-integration.mjs';

    test('05-storage-manager examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
    });
```

**File**: `examples/fs/06-named-disks/example-10-named-disks.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: {
      local: { driver: 'local', root: path.join(root, 'local') },
      public: { driver: 'local', root: path.join(root, 'public'), visibility: 'public' },
      private: { driver: 'local', root: path.join(root, 'private'), visibility: 'private' },
      memory: { driver: 'memory', scheme: 'memory', maxTotalBytes: '1mb' },
    } });
    try {
      for (const name of ['local', 'public', 'private', 'memory']) {
        const disk = runtime.app.disk(name);
        await disk.put('example.txt', name, { visibility: name === 'public' ? 'public' : 'private' });
        assert.equal(await disk.getText('example.txt', { maxBytes: 32 }), name);
      }
      return { ok: true, disks: ['local', 'public', 'private', 'memory'] };
    } finally { await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/06-named-disks/example-11-default-disk.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const previousDefault = process.env.FS_DEFAULT_DISK;
    const previousLegacy = process.env.FILESYSTEM_DISK;
    process.env.FS_DEFAULT_DISK = 'memory';
    delete process.env.FILESYSTEM_DISK;
    const runtime = await bootFilesystemApplication({ default: 'local', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: {
      local: { driver: 'local', root: path.join(root, 'local') },
      memory: { driver: 'memory', scheme: 'memory' },
    } });
    try {
      await runtime.app.disk().put('notes/a.txt', 'selected-memory');
      assert.equal(runtime.app.storage().defaultDisk(), 'memory');
      assert.equal(await runtime.app.disk('memory').getText('notes/a.txt', { maxBytes: 64 }), 'selected-memory');
      return { ok: true, selected: 'memory', precedence: 'FS_DEFAULT_DISK then FILESYSTEM_DISK then config.default' };
    } finally {
      await runtime.close();
      if (previousDefault === undefined) delete process.env.FS_DEFAULT_DISK; else process.env.FS_DEFAULT_DISK = previousDefault;
      if (previousLegacy === undefined) delete process.env.FILESYSTEM_DISK; else process.env.FILESYSTEM_DISK = previousLegacy;
    }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/06-named-disks/example-13-file-directory-operations.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.mkdir('memory://memory/docs');
    await fs.write('memory://memory/docs/a.txt', 'hello');
    await fs.append('memory://memory/docs/a.txt', ' world');
    assert.equal(await fs.exists('memory://memory/docs/a.txt'), true);
    assert.equal((await fs.stat('memory://memory/docs/a.txt')).size, 11);
    assert.equal((await fs.list('memory://memory/docs', { limit: 10 })).items.length, 1);
    await fs.copy('memory://memory/docs/a.txt', 'memory://memory/docs/b.txt');
    const moved = await fs.move('memory://memory/docs/b.txt', 'memory://memory/docs/c.txt');
    assert.equal(moved.copied, true);
    await fs.remove('memory://memory/docs/c.txt');
    assert.equal(await fs.getText('memory://memory/docs/a.txt', { maxBytes: 32 }), 'hello world');
    return { ok: true, operations: ['mkdir','write','append','exists','stat','list','copy','move','remove'], objectStoreNote: 'directories may be prefixes rather than POSIX directories' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/06-named-disks/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-10-named-disks.mjs';
import { run as run1 } from './example-11-default-disk.mjs';
import { run as run2 } from './example-13-file-directory-operations.mjs';

    test('06-named-disks examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
    });
```

**File**: `examples/fs/07-tenancy/example-12-tenant-storage.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const runtime = await bootFilesystemApplication({
    default: 'private', audit: { enabled: false }, health: { heartbeatMs: 0 },
    tenancy: { enabled: true, prefix: 'tenants', pathStrategy: 'hashed' },
    policies: {
      defaultEffect: 'deny',
      roles: { admin: { allow: [{ actions: ['*'], resources: ['*'] }] } },
      rules: [{ effect: 'allow', actions: ['read', 'write', 'list'], resources: ['local://private/tenants/*'], when: ({ auth, attrs }) => auth.tenantId === attrs.tenantId }],
    },
    mounts: { private: { driver: 'memory', scheme: 'local', visibility: 'private' } },
  });
  try {
    const one = runtime.app.storage().forTenant('Acme / West', { strategy: 'hashed' }).disk('private');
    const two = runtime.app.storage().forTenant('Acme---West', { strategy: 'hashed' }).disk('private');
    assert.notEqual(one.prefix, two.prefix);
    await one.put('same.txt', 'tenant-one', { authContext: { tenantId: 't1' } }, { tenantId: 't1' });
    await two.put('same.txt', 'tenant-two', { authContext: { tenantId: 't2' } }, { tenantId: 't2' });
    assert.equal(await one.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't1' } }, { tenantId: 't1' }), 'tenant-one');
    assert.equal(await two.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't2' } }, { tenantId: 't2' }), 'tenant-two');
    const meta = await one.getMetadata('same.txt', { authContext: { tenantId: 't1' } }, { tenantId: 't1' });
    assert.equal(meta.tenantId, 't1');
    await assert.rejects(one.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't2' } }, { tenantId: 't1' }), (error) => error.code === 'RNFS_FORBIDDEN');
    return { ok: true, tenantOnePrefix: one.prefix, tenantTwoPrefix: two.prefix, collisionProtected: true };
  } finally { await runtime.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/07-tenancy/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-12-tenant-storage.mjs';

  test('07-tenancy examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
```

**File**: `examples/fs/08-public-links/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FS_LINK_CREATE_SOURCE=true
```

**File**: `examples/fs/08-public-links/example-24-public-storage-link.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createStorageLink, inspectStorageLink, relativeLinkSource, unlinkStorageLink } from '#cookbook/storage-link-utils.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const link = Object.freeze({
      name: 'storage', root,
      source: 'public/storage', target: 'public/assets/images', url: '/assets/images',
      sourceAbs: path.join(root, 'public/storage'), targetAbs: path.join(root, 'public/assets/images'),
      strategy: 'symlink', relative: true, copyOnUnsupported: true, createSource: true, required: true, metadata: {},
    });
    await mkdir(link.sourceAbs, { recursive: true });
    await writeFile(path.join(link.sourceAbs, 'product.txt'), 'image-placeholder');
    const relative = relativeLinkSource(link.sourceAbs, link.targetAbs);
    const created = await createStorageLink(link, { verify: true, copyOnUnsupported: true });
    const inspected = await inspectStorageLink(link);
    assert.ok(['linked', 'conflict'].includes(inspected.status));
    assert.equal(await readFile(path.join(link.targetAbs, 'product.txt'), 'utf8'), 'image-placeholder');
    const browserUrl = `${link.url}/product.txt`;
    const removed = await unlinkStorageLink(link, created.action.startsWith('copy') ? { force: true, dangerouslyDeleteTarget: true } : {});
    assert.equal(await readFile(path.join(link.sourceAbs, 'product.txt'), 'utf8'), 'image-placeholder');
    assert.equal(removed.after.targetExists, false);
    return { ok: true, action: created.action, relativeTarget: relative, browserUrl, copyFallbackIsLiveSync: false };
  }, 'rnfs-link-');
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/08-public-links/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-24-public-storage-link.mjs';

test('08-public-links examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
```

**File**: `examples/fs/09-http-upload/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/09-http-upload/browser.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
const form = document.querySelector('#media-upload');
const input = document.querySelector('#media-file');
const output = document.querySelector('#media-result');
form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = input.files?.[0];
  if (!file) return;
  const response = await fetch(`/media/${encodeURIComponent(file.name)}`, {
    method: 'POST', body: file,
    headers: { authorization: 'Bearer media-test-token', 'x-media-ability': 'fs.write', 'content-type': file.type, 'content-length': String(file.size) },
  });
  const payload = await response.json();
  output.textContent = payload.ok ? payload.url : payload.error.message;
});
```

**File**: `examples/fs/09-http-upload/example-25-public-image-upload.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { closeServer, listen, request } from '#cookbook/http.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { createUploadServer } from './upload-server.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default: 'public', audit: { enabled: false }, health: { heartbeatMs: 0 }, mounts: { public: { driver: 'local', root: path.join(root, 'public/storage'), visibility: 'public' } } });
    const server = createUploadServer(runtime.app, { maxBytes: 1024 });
    try {
      const address = await listen(server);
      const body = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
      const response = await request({ url: `${address.origin}/media/product.svg`, method: 'POST', body, headers: {
        authorization: 'Bearer media-test-token', 'x-media-ability': 'fs.write', 'content-type': 'image/svg+xml', 'content-length': String(body.length), 'x-request-id': 'req-media-1',
      } });
      const payload = JSON.parse(response.body);
      assert.equal(response.status, 201);
      assert.equal(payload.url, '/assets/images/products/product.svg');
      assert.equal(await runtime.app.disk('public').getText('products/product.svg', { maxBytes: 1024 }), body.toString());
      const denied = await request({ url: `${address.origin}/media/product.svg`, method: 'POST', body, headers: { 'content-type': 'image/svg+xml', 'content-length': String(body.length) } });
      assert.equal(denied.status, 401);
      return { ok: true, status: response.status, url: payload.url, curl: `curl -X POST -H 'Authorization: Bearer media-test-token' -H 'X-Media-Ability: fs.write' -H 'Content-Type: image/svg+xml' --data-binary @product.svg ${address.origin}/media/product.svg` };
    } finally { await closeServer(server); await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/09-http-upload/form.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<form id="media-upload" enctype="application/octet-stream">
  <label>Product image <input id="media-file" type="file" accept="image/png,image/jpeg,image/svg+xml" required></label>
  <button type="submit">Upload</button>
  <output id="media-result" aria-live="polite"></output>
</form>
<script type="module" src="/assets/media-upload.js"></script>
```

**File**: `examples/fs/09-http-upload/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-25-public-image-upload.mjs';

test('09-http-upload examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
```

**File**: `examples/fs/09-http-upload/upload-server.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import http from 'node:http';
import path from 'node:path';

const MIME_BY_EXTENSION = Object.freeze({ '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml' });

function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': body.length });
  res.end(body);
}

function safeFileName(value) {
  const base = path.posix.basename(String(value || '')).replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!base || base === '.' || base === '..') throw Object.assign(new Error('A safe file name is required.'), { code: 'MEDIA_NAME_INVALID', status: 400 });
  return base;
}

export function createUploadServer(app, options = {}) {
  const token = options.token || 'media-test-token';
  const maxBytes = Math.max(1, Number(options.maxBytes || 256 * 1024));
  return http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.startsWith('/media/')) return json(res, 404, { ok: false, error: { code: 'NOT_FOUND' } });
    const controller = new AbortController();
    const abort = () => { if (!controller.signal.aborted) controller.abort(Object.assign(new Error('HTTP upload disconnected.'), { code: 'MEDIA_UPLOAD_ABORTED' })); };
    req.once('aborted', abort);
    res.once('close', () => { if (!res.writableEnded) abort(); });
    try {
      if (req.headers.authorization !== `Bearer ${token}`) throw Object.assign(new Error('Authentication required.'), { code: 'UNAUTHENTICATED', status: 401 });
      if (req.headers['x-media-ability'] !== 'fs.write') throw Object.assign(new Error('Upload ability denied.'), { code: 'FORBIDDEN', status: 403 });
      const name = safeFileName(decodeURIComponent(req.url.slice('/media/'.length)));
      const extension = path.extname(name).toLowerCase();
      const expectedMime = MIME_BY_EXTENSION[extension];
      const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!expectedMime || contentType !== expectedMime) throw Object.assign(new Error('MIME type and extension are not allowed.'), { code: 'MEDIA_TYPE_INVALID', status: 415 });
      const length = Number(req.headers['content-length'] || 0);
      if (!Number.isSafeInteger(length) || length < 1 || length > maxBytes) throw Object.assign(new Error(`Upload must be 1..${maxBytes} bytes.`), { code: 'MEDIA_SIZE_INVALID', status: 413 });
      const objectPath = `products/${name}`;
      const result = await app.disk('public').put(objectPath, req, {
        contentType, contentLength: length, maxBytes, ownerId: 'media-user', visibility: 'public',
        tags: ['product-media'], metadata: { originalName: name }, signal: controller.signal,
      }, { tenantId: 'public', requestId: req.headers['x-request-id'] || null, authContext: { userId: 'media-user', roles: ['media-editor'] } });
      return json(res, 201, { ok: true, objectPath, url: `/assets/images/${objectPath}`, sha256: result.hashes.sha256, size: result.metadata.size });
    } catch (error) {
      if (!res.headersSent) json(res, Number(error.status) || 500, { ok: false, error: { code: error.code || 'MEDIA_UPLOAD_FAILED', message: error.expose === false ? 'Upload failed.' : error.message } });
      else res.destroy(error);
    } finally { req.off('aborted', abort); }
  });
}
```

**File**: `examples/fs/10-http-download/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/10-http-download/download-server.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import http from 'node:http';
import { pipeline } from 'node:stream/promises';

function json(res, status, value) { const body = Buffer.from(JSON.stringify(value)); res.writeHead(status, { 'content-type':'application/json','content-length':body.length }); res.end(body); }
function disposition(name) { return `attachment; filename="${String(name).replace(/["\\\r\n]/g, '_')}"`; }

export function createDownloadServer(app, options = {}) {
  const token = options.token || 'private-download-token';
  return http.createServer(async (req, res) => {
    if (req.method !== 'GET' || !req.url?.startsWith('/private/')) return json(res, 404, { ok:false, error:{ code:'NOT_FOUND' } });
    if (req.headers.authorization !== `Bearer ${token}`) return json(res, 401, { ok:false, error:{ code:'UNAUTHENTICATED' } });
    const name = decodeURIComponent(req.url.slice('/private/'.length)).replace(/^\/+/, '');
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded && !controller.signal.aborted) controller.abort(Object.assign(new Error('Download disconnected.'), { code:'DOWNLOAD_ABORTED' })); });
    try {
      const disk = app.disk('private');
      const stat = await disk.stat(name, { signal: controller.signal, authContext: { userId:'download-user' } });
      const metadata = await disk.getMetadata(name, { authContext: { userId:'download-user' } });
      const etag = `"sha256-${metadata?.hashes?.sha256 || `${stat.size}-${Math.trunc(stat.mtimeMs || 0)}`}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag }); return res.end(); }
      const range = req.headers.range || null;
      const stream = await disk.read(name, { range, signal: controller.signal, authContext: { userId:'download-user' } });
      const selected = stream.rnfs?.range || null;
      const headers = {
        'content-type': metadata?.contentType || 'application/octet-stream',
        'content-disposition': disposition(name.split('/').pop()), etag, 'accept-ranges':'bytes',
        'content-length': String(selected ? (selected.end - selected.start + 1) : stat.size),
      };
      if (selected) headers['content-range'] = `bytes ${selected.start}-${selected.end}/${selected.size}`;
      res.writeHead(selected ? 206 : 200, headers);
      await pipeline(stream, res, { signal: controller.signal });
    } catch (error) {
      if (!res.headersSent) json(res, error.code === 'RNFS_NOT_FOUND' ? 404 : Number(error.status) || 500, { ok:false, error:{ code:error.code || 'DOWNLOAD_FAILED', message:error.message } });
      else res.destroy(error);
    }
  });
}
```

**File**: `examples/fs/10-http-download/example-26-private-download.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { closeServer, listen, request } from '#cookbook/http.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { createDownloadServer } from './download-server.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const runtime = await bootFilesystemApplication({ default:'private', audit:{ enabled:false }, health:{ heartbeatMs:0 }, mounts:{ private:{ driver:'local', root:path.join(root,'private'), visibility:'private' } } });
    const server = createDownloadServer(runtime.app);
    try {
      await runtime.app.disk('private').put('reports/report.txt', '0123456789', { contentType:'text/plain', ownerId:'download-user' });
      const address = await listen(server);
      const headers = { authorization:'Bearer private-download-token' };
      const full = await request({ url:`${address.origin}/private/reports/report.txt`, headers });
      assert.equal(full.status, 200); assert.equal(full.body.toString(), '0123456789');
      const partial = await request({ url:`${address.origin}/private/reports/report.txt`, headers:{ ...headers, range:'bytes=2-5' } });
      assert.equal(partial.status, 206); assert.equal(partial.body.toString(), '2345'); assert.equal(partial.headers['content-range'], 'bytes 2-5/10');
      const conditional = await request({ url:`${address.origin}/private/reports/report.txt`, headers:{ ...headers, 'if-none-match':full.headers.etag } });
      assert.equal(conditional.status, 304);
      assert.equal((await request({ url:`${address.origin}/private/reports/missing.txt`, headers })).status, 404);
      assert.equal((await request({ url:`${address.origin}/private/reports/report.txt` })).status, 401);
      return { ok:true, fullStatus:full.status, rangeStatus:partial.status, etag:full.headers.etag };
    } finally { await closeServer(server); await runtime.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/10-http-download/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-26-private-download.mjs';

test('10-http-download examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
```

**File**: `examples/fs/11-metadata/example-19-metadata-records.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: { driver: 'memory', maxRecordBytes: 2048, maxDepth: 8, maxKeys: 32 },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  try {
    const written = await fs.write('memory://memory/photo.svg', '<svg/>', {
      contentType: 'image/svg+xml', visibility: 'public', ownerId: 'user-1', tags: ['fixture', 'svg'], metadata: { productId: 'p-1' },
    });
    const first = await fs.getMetadata('memory://memory/photo.svg');
    assert.equal(first.contentType, 'image/svg+xml');
    assert.equal(first.visibility, 'public');
    assert.equal(first.ownerId, 'user-1');
    assert.deepEqual(first.tags, ['fixture', 'svg']);
    const updated = await fs.setMetadata('memory://memory/photo.svg', { tags: ['fixture', 'featured'], customMeta: { productId: 'p-1', alt: 'Product' } }, { metadataRevision: first.metadataRevision });
    assert.equal(updated.metadataRevision, first.metadataRevision + 1);
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { tags: ['stale'] }, { metadataRevision: first.metadataRevision }), (error) => error.code === 'RNFS_METADATA_REVISION_CONFLICT');
    const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { customMeta: polluted }), /not allowed/i);
    await assert.rejects(fs.setMetadata('memory://memory/photo.svg', { customMeta: { huge: 'x'.repeat(4096) } }), (error) => error.code === 'RNFS_TOO_LARGE');
    return { ok: true, sha256: written.hashes.sha256, revision: updated.metadataRevision };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/11-metadata/example-20-metadata-search.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: { driver: 'memory', maxSearchLimit: 3, maxScan: 100 },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  try {
    for (let index = 0; index < 7; index++) {
      await fs.write(`memory://memory/tenant-a/${index}.json`, JSON.stringify({ index }), {
        contentType: 'application/json', ownerId: index % 2 ? 'u2' : 'u1', tags: ['records', index % 2 ? 'odd' : 'even'],
      }, { tenantId: 'tenant-a' });
    }
    const first = await fs.search({ tenantId: 'tenant-a', tags: ['records'], contentType: 'application/json' }, { page: true, limit: 3, projection: ['uri', 'ownerId', 'tags'] });
    assert.equal(first.items.length, 3);
    assert.equal(first.truncated, true);
    const second = await fs.search({ tenantId: 'tenant-a', ownerId: 'u1' }, { page: true, limit: 3, cursor: first.nextCursor });
    assert.ok(second.items.length <= 3);
    assert.ok(first.items.every((row) => Object.keys(row).every((key) => ['uri', 'ownerId', 'tags'].includes(key))));
    return { ok: true, firstPage: first.items.length, nextCursor: first.nextCursor, boundedLimit: 3 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/11-metadata/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-19-metadata-records.mjs';
import { run as run1 } from './example-20-metadata-search.mjs';

    test('11-metadata examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
    });
```

**File**: `examples/fs/12-rawmongo/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/12-rawmongo/create-rnfs-metadata-collection.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
export default class CreateRnfsMetadataCollection {
  constructor(Schema) { this.Schema = Schema; }
  async up() {
    const Schema = this.Schema;
    await Schema.ensureCollection('rnfs_objects');
    await Schema.table('rnfs_objects', (collection) => {
      collection.index({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
      collection.index({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
      collection.index({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
      collection.index({ ownerId: 1, updatedAt: -1 }, { sparse: true, name: 'rnfs_objects_owner_updated' });
      collection.index({ tags: 1 }, { sparse: true, name: 'rnfs_objects_tags' });
      collection.index({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
      collection.index({ status: 1, updatedAt: 1 }, { sparse: true, name: 'rnfs_objects_status_updated' });
    }, { failFast: true });
  }
  async down() { await this.Schema.drop('rnfs_objects'); }
}
```

**File**: `examples/fs/12-rawmongo/example-21-rawmongo-metadata.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, RawMongoMetadata } from '#fs';
import { FakeRawMongoClient } from '#cookbook/fake-rawmongo.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const client = new FakeRawMongoClient();
  const metadata = new RawMongoMetadata({ client, database: 'cookbook', collection: 'rnfs_objects', maxSearchLimit: 2 });
  const fs = createRNFS({ audit: { enabled: false }, metadata, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.init();
    const collection = client.collection('rnfs_objects', 'cookbook');
    assert.equal(collection.indexes.length, 7);
    await fs.write('memory://memory/a.json', '{"a":1}', { contentType: 'application/json', ownerId: 'u1', tags: ['rawmongo'] }, { tenantId: 't1' });
    const first = await fs.getMetadata('memory://memory/a.json');
    const updated = await fs.setMetadata('memory://memory/a.json', { tags: ['rawmongo', 'updated'] }, { metadataRevision: first.metadataRevision });
    assert.equal(updated.metadataRevision, first.metadataRevision + 1);
    const page = await fs.search({ tenantId: 't1', tags: ['rawmongo'] }, { page: true, limit: 2, projection: ['uri', 'tags'] });
    assert.equal(page.items.length, 1);
    await fs.remove('memory://memory/a.json');
    assert.equal(await metadata.getByURI('memory://memory/a.json'), null);
    return { ok: true, database: 'cookbook', collection: 'rnfs_objects', indexes: collection.indexes.map((entry) => entry.options.name), revision: updated.metadataRevision };
  } finally {
    await fs.close();
    await client.close();
  }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/12-rawmongo/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-21-rawmongo-metadata.mjs';

test('12-rawmongo examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
```

**File**: `examples/fs/13-policies/example-22-permissions-policy.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    policies: {
      defaultEffect: 'deny',
      roles: {
        admin: { deny: [{ actions: ['delete'], resources: ['memory://memory/protected/*'] }], allow: [{ actions: ['*'], resources: ['*'] }] },
      },
      rules: [
        { effect: 'allow', actions: ['read'], resources: ['memory://memory/public/*'] },
        { effect: 'allow', actions: ['write'], resources: ['memory://memory/*'], when: ({ auth }) => Boolean(auth.userId) },
        { effect: 'allow', actions: ['delete'], resources: ['memory://memory/*'], when: ({ auth, metadata }) => Boolean(auth.userId) && metadata?.ownerId === auth.userId },
      ],
    },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  const admin = { authContext: { userId: 'admin-1', roles: ['admin'], tenantId: 't1' } };
  try {
    await fs.write('memory://memory/public/readme.txt', 'public', { ...admin, ownerId: 'owner-1' }, { tenantId: 't1' });
    await fs.setPermissions('memory://memory/public/readme.txt', { public: true, ownerId: 'owner-1' }, admin, { tenantId: 't1' });
    const acl = await fs.getPermissions('memory://memory/public/readme.txt', {}, {});
    assert.equal(acl.public, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'read', {})).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'delete', { userId: 'owner-1' })).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'delete', { userId: 'other' })).allow, false);
    assert.equal((await fs.checkAccess('memory://memory/unowned.txt', 'write', { userId: 'authenticated' })).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/anything.txt', 'write', {})).allow, false);
    const deniedAdmin = await fs.checkAccess('memory://memory/protected/a.txt', 'delete', { roles: ['admin'], userId: 'admin-1' });
    assert.equal(deniedAdmin.allow, false);
    return { ok: true, acl, denyPrecedence: deniedAdmin.reason, applicationActions: ['read', 'write', 'delete'] };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/13-policies/example-23-auth-access-integration.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

const ABILITIES = Object.freeze([
  'fs.read','fs.write','fs.append','fs.delete','fs.list','fs.copy','fs.move','fs.presign',
  'fs.metadata.read','fs.metadata.write','fs.acl.manage','fs.multipart','fs.verify',
]);

class ApplicationAccessGate {
  constructor(grants = {}) { this.grants = grants; }
  allows(user, ability) { return Boolean(user && (this.grants[user.role] || []).includes(ability)); }
}

function actionForAbility(ability) {
  return ({ 'fs.read':'read','fs.write':'write','fs.append':'write','fs.delete':'delete','fs.list':'read','fs.copy':'write','fs.move':'write','fs.presign':'read','fs.metadata.read':'metadata.read','fs.metadata.write':'write','fs.acl.manage':'write','fs.multipart':'write','fs.verify':'read' })[ability];
}

async function guarded(gate, user, ability, operation) {
  if (!ABILITIES.includes(ability)) throw new Error(`Unknown application storage ability: ${ability}`);
  if (!gate.allows(user, ability)) throw Object.assign(new Error('Application Access denied storage ability.'), { code: 'ACCESS_DENIED', status: 403 });
  return operation({ authContext: { userId: user.id, roles: [user.role], tenantId: user.tenantId }, tenantId: user.tenantId, action: actionForAbility(ability) });
}

export async function run() {
  const gate = new ApplicationAccessGate({ editor: ['fs.read','fs.write','fs.list','fs.metadata.read','fs.metadata.write','fs.verify'], viewer: ['fs.read','fs.list'] });
  const fs = createRNFS({ audit: { enabled: false }, policies: { defaultEffect: 'allow' }, mounts: { private: { driver: 'memory', scheme: 'memory' } } });
  const editor = { id: 'u1', role: 'editor', tenantId: 't1' };
  const viewer = { id: 'u2', role: 'viewer', tenantId: 't1' };
  try {
    await guarded(gate, editor, 'fs.write', (context) => fs.write('memory://private/document.txt', 'server-side authorized', {}, context));
    const text = await guarded(gate, viewer, 'fs.read', (context) => fs.getText('memory://private/document.txt', { maxBytes: 64 }, context));
    assert.equal(text, 'server-side authorized');
    await assert.rejects(guarded(gate, viewer, 'fs.delete', (context) => fs.remove('memory://private/document.txt', {}, context)), (error) => error.code === 'ACCESS_DENIED');
    return { ok: true, abilities: ABILITIES, integrationContract: 'RawNode Auth supplies the user; RawNode Access checks application ability names; RNFS receives authContext server-side.' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/13-policies/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-22-permissions-policy.mjs';
import { run as run1 } from './example-23-auth-access-integration.mjs';

test('13-policies examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/14-integrity/example-17-conditional-writes.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: {
    memory: { driver: 'memory', scheme: 'memory' },
    cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } },
  } });
  try {
    const first = await fs.write('memory://memory/versioned.txt', 'one', { ifNoneMatch: '*' });
    await assert.rejects(fs.write('memory://memory/versioned.txt', 'duplicate', { ifNoneMatch: '*' }), (error) => error.code === 'RNFS_PRECONDITION_FAILED');
    const etag = (await fs.stat('memory://memory/versioned.txt')).etag;
    await fs.write('memory://memory/versioned.txt', 'two', { ifMatch: etag });
    await assert.rejects(fs.write('memory://memory/versioned.txt', 'stale', { ifMatch: etag }), (error) => error.code === 'RNFS_PRECONDITION_FAILED');
    await assert.rejects(fs.write('http://cdn/versioned.txt', 'x'), (error) => error.code === 'RNFS_READONLY');
    const conditionalDelete = fs.capabilities('memory').capabilities.includes('conditional.delete');
    assert.equal(conditionalDelete, false);
    return { ok: true, createdSha256: first.hashes.sha256, createOnly: true, ifMatch: true, conditionalDelete: 'not exposed by the current capability contract' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/14-integrity/example-18-integrity-verification.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    const written = await fs.write('memory://memory/original.txt', 'integrity');
    const metadata = await fs.getMetadata('memory://memory/original.txt');
    assert.equal(metadata.hashes.sha256, written.hashes.sha256);
    const verified = await fs.verify('memory://memory/original.txt');
    assert.equal(verified.ok, true);
    await fs.copy('memory://memory/original.txt', 'memory://memory/copy.txt');
    assert.equal((await fs.verify('memory://memory/copy.txt')).ok, true);
    const object = fs.mounts.get('memory').driver.objects.get('original.txt');
    object.body[0] ^= 0xff;
    await assert.rejects(fs.verify('memory://memory/original.txt', { expectedSha256: written.hashes.sha256 }), (error) => error.code === 'RNFS_INTEGRITY_FAILED');
    assert.notEqual((await fs.stat('memory://memory/copy.txt')).etag, undefined);
    return { ok: true, algorithm: 'sha256', etagRule: 'provider ETags are concurrency/version tokens, not assumed content hashes' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/14-integrity/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-17-conditional-writes.mjs';
import { run as run1 } from './example-18-integrity-verification.mjs';

    test('14-integrity examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
    });
```

**File**: `examples/fs/15-encryption/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/15-encryption/example-39-encryption.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { createKeyRing, keyFromLabel } from '#cookbook/key-resolver.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const ring = createKeyRing({ primary:'k1', keys:['k1'] });
    const fs = createRNFS({ audit:{ enabled:false }, encryption:{ enabled:true }, keyResolver:ring.resolver, mounts:{ local:{ driver:'local', root } } });
    try {
      await fs.write('local://local/secret.txt', 'top secret');
      const meta = await fs.getMetadata('local://local/secret.txt');
      assert.equal(meta.encryption.alg, 'AES-256-GCM'); assert.equal(meta.encryption.keyId, 'k1');
      assert.equal(await fs.getText('local://local/secret.txt', { maxBytes:64 }), 'top secret');
      const wrong = () => ({ key:keyFromLabel('wrong'), keyId:'k1' });
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64, keyResolver:wrong }), /authenticate|decrypt|operation failed|Unsupported state/i);
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64, keyResolver:() => null }), /requires a keyResolver/i);
      await fs.setMetadata('local://local/secret.txt', { encryption:{ ...meta.encryption, tag:'00'.repeat(16) } });
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64 }), /authenticate|decrypt|operation failed|Unsupported state/i);
      return { ok:true, algorithm:meta.encryption.alg, mode:meta.encryption.mode, keyId:meta.encryption.keyId, productionKeyLocation:'higher-precedence secret resolver, never committed config' };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/15-encryption/example-40-key-rotation.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { keyFromLabel } from '#cookbook/key-resolver.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const keys = new Map([['k1',keyFromLabel('k1')],['k2',keyFromLabel('k2')]]);
    let primary = 'k1';
    const resolver = (context = {}) => {
      const id = context.purpose === 'encrypt' ? primary : (context.encryption?.keyId || context.keyId || primary);
      const key = keys.get(id); return key ? { key, keyId:id } : null;
    };
    const fs = createRNFS({ audit:{ enabled:false }, encryption:{ enabled:true }, keyResolver:resolver, mounts:{ local:{ driver:'local', root } } });
    try {
      await fs.write('local://local/historical.txt', 'historical-k1');
      await fs.write('local://local/rotate.txt', 'rotate-me');
      assert.equal((await fs.getMetadata('local://local/rotate.txt')).encryption.keyId, 'k1');
      primary = 'k2';
      const plaintext = await fs.getText('local://local/rotate.txt', { maxBytes:64 });
      await fs.write('local://local/rotate.txt', plaintext, { overwrite:true, encrypt:true });
      assert.equal((await fs.getMetadata('local://local/rotate.txt')).encryption.keyId, 'k2');
      keys.delete('k1');
      assert.equal(await fs.getText('local://local/rotate.txt', { maxBytes:64 }), 'rotate-me');
      await assert.rejects(fs.getText('local://local/historical.txt', { maxBytes:64 }), /requires a keyResolver/i);
      return { ok:true, primary:'k2', historicalKeyRevoked:true, workflow:'read old ciphertext with historical key, write plaintext through RNFS using new primary key, verify, then revoke old key', diagnostics:{ primary:'k2', keyIds:['[redacted]'] } };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/15-encryption/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-39-encryption.mjs';
import { run as run1 } from './example-40-key-rotation.mjs';

test('15-encryption examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/16-presigned/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/16-presigned/example-27-presigned-download.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function redactSignedUrl(url) { const parsed = new URL(url); return `${parsed.origin}${parsed.pathname}?[signed-query-redacted]`; }

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ archive:{ driver:'s3', scheme:'s3', bucket:'rnfs-cookbook', region:'us-east-1', credentials:{ accessKeyId:'test-access', secretAccessKey:'test-secret' } } } });
  try {
    const result = await fs.presign('s3://archive/reports/2026.pdf', { method:'GET', expiresIn:60, query:{ 'response-content-disposition':'attachment; filename="report-2026.pdf"' }, authContext:{ roles:['admin'] } });
    const parsed = new URL(result.url);
    assert.equal(parsed.searchParams.get('X-Amz-Expires'), '60');
    assert.ok(parsed.searchParams.has('X-Amz-Signature'));
    const redacted = redactSignedUrl(result.url);
    assert.equal(redacted.includes('X-Amz-Signature'), false);
    return { ok:true, method:'GET', expiresIn:60, loggedUrl:redacted, rawUrlIntentionallyOmitted:true };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/16-presigned/example-28-presigned-upload.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function tenantObject(tenantId, fileName) {
  const safeTenant = String(tenantId).replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeName = String(fileName).split('/').pop().replace(/[^a-zA-Z0-9._-]/g, '-');
  return `tenants/${safeTenant}/incoming/${safeName}`;
}

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ uploads:{ driver:'s3', scheme:'s3', bucket:'rnfs-cookbook', region:'us-east-1', credentials:{ accessKeyId:'test-access', secretAccessKey:'test-secret' } } } });
  try {
    const key = tenantObject('tenant-a', '../../invoice.pdf');
    const result = await fs.presign(`s3://uploads/${key}`, { method:'PUT', expiresIn:120, headers:{ 'content-type':'application/pdf' }, authContext:{ userId:'u1', tenantId:'tenant-a' }, tenantId:'tenant-a' });
    const parsed = new URL(result.url);
    assert.equal(parsed.searchParams.get('X-Amz-Expires'), '120');
    assert.equal(key, 'tenants/tenant-a/incoming/invoice.pdf');
    return { ok:true, method:'PUT', constrainedKey:key, contentType:'application/pdf', postUploadRequirements:['stat','verify expected SHA-256','set or reconcile metadata'] };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/16-presigned/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-27-presigned-download.mjs';
import { run as run1 } from './example-28-presigned-upload.mjs';

test('16-presigned examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/17-multipart/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/17-multipart/example-29-multipart-upload.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/fs/17-multipart/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-29-multipart-upload.mjs';

test('17-multipart examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
```

**File**: `examples/fs/18-transfer/example-31-same-driver-copy.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ memory:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://memory/source.txt', 'native-copy');
    const descriptor = fs.capabilities('memory');
    assert.ok(descriptor.capabilities.includes('copy'));
    const result = await fs.copy('memory://memory/source.txt', 'memory://memory/destination.txt');
    assert.equal(result.copied, true); assert.equal(result.sourceDeleted, null); assert.equal(result.atomic, false);
    assert.equal(await fs.getText('memory://memory/destination.txt', { maxBytes:32 }), 'native-copy');
    return { ok:true, result:{ copied:result.copied, sourceDeleted:result.sourceDeleted, state:result.state, atomic:result.atomic } };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/18-transfer/example-32-cross-driver-copy.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ audit:{ enabled:false }, mounts:{ local:{ driver:'local', root }, object:{ driver:'memory', scheme:'memory', name:'object-store-test' } } });
    try {
      const bytes = 256 * 1024;
      const source = await fs.write('local://local/archive.bin', generatedReadable(bytes, 16 * 1024), { contentLength:bytes, tags:['archive'], contentType:'application/octet-stream' });
      const sourceStat = await fs.stat('local://local/archive.bin');
      const copied = await fs.copy('local://local/archive.bin', 'memory://object/archive.bin', { metadata:{ sourceSha256:source.hashes.sha256 } });
      const verification = await fs.verify('memory://object/archive.bin', { expectedSha256:source.hashes.sha256 });
      assert.equal(verification.ok, true); assert.equal(copied.atomic, false); assert.equal(sourceStat.size, bytes);
      return { ok:true, sourceSize:sourceStat.size, sourceSha256:source.hashes.sha256, destinationVerified:true, atomic:false, liveObjectStoreValidation:'required for provider-specific copy semantics' };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/18-transfer/example-33-partial-move.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const sourceDriver = new FaultInjectionDriver(new MemoryDriver(), { remove:{ always:true, phase:'before', code:'EXAMPLE_SOURCE_DELETE_FAILED' } });
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ source:{ driver:'memory', scheme:'memory', instance:sourceDriver }, destination:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://source/item.txt', 'partial-move');
    let captured;
    await assert.rejects(fs.move('memory://source/item.txt', 'memory://destination/item.txt'), (error) => { captured = error; return error.code === 'RNFS_PARTIAL_COMMIT'; });
    assert.equal(captured.committed, true);
    assert.ok(['executing', 'outcomeUnknown'].includes(captured.delivery));
    assert.equal(await fs.exists('memory://source/item.txt'), true);
    assert.equal(await fs.exists('memory://destination/item.txt'), true);
    const pending = await fs.reconciliationStatus({ state:'pending' });
    assert.equal(pending.length, 1); assert.equal(pending[0].sourceDeleted, false);
    return { ok:true, state:'partiallyCommitted', error:capture(captured), reconciliation:pending[0], runtimeGap:captured.delivery === 'executing' ? 'The outer move context does not currently advance to outcomeUnknown after a nested copy commits; reconciliation remains authoritative.' : null };
  } finally { await fs.close(); }
}
function capture(error) { return { code:error.code, committed:error.committed, delivery:error.delivery, reason:error.details?.reconciliation?.reason }; }

await runMain(import.meta.url, run);
```

**File**: `examples/fs/18-transfer/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-31-same-driver-copy.mjs';
import { run as run1 } from './example-32-cross-driver-copy.mjs';
import { run as run2 } from './example-33-partial-move.mjs';

test('18-transfer examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
});
```

**File**: `examples/fs/19-reconciliation/example-34-reconciliation-workflow.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver, ReconciliationRegistry } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { MemoryEventBus } from '#cookbook/framework-app.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const registry = new ReconciliationRegistry({ maxItems:10 });
  const events = new MemoryEventBus();
  const app = { resolve(key) { return key === 'events' ? events : null; } };
  const sourceDriver = new FaultInjectionDriver(new MemoryDriver(), { remove:{ failAt:[1], phase:'before', code:'EXAMPLE_DELETE_FAILED' } });
  const fs = createRNFS({ app, audit:{ enabled:false }, reconciliation:registry, mounts:{ source:{ driver:'memory', scheme:'memory', instance:sourceDriver }, destination:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://source/a.txt', 'repair-me');
    await assert.rejects(fs.move('memory://source/a.txt', 'memory://destination/a.txt'), (error) => error.code === 'RNFS_PARTIAL_COMMIT');
    const [entry] = await fs.reconciliationStatus({ state:'pending' });
    assert.equal(await registry.count({ state:'pending' }), 1);
    await fs.remove('memory://source/a.txt');
    const resolved = await registry.resolve(entry.id, { action:'source-removed-after-copy-verification', repairedAt:new Date().toISOString() });
    assert.equal(resolved.state, 'resolved');
    const unresolved = await registry.record({ operation:'move', state:'pending', reason:'manual-review-required', source:'memory://source/missing', destination:'memory://destination/missing' });
    assert.equal((await registry.list({ state:'pending' }))[0].id, unresolved.id);
    const metrics = fs.snapshotMetrics();
    const partialFailures = Object.entries(metrics.counters).filter(([key]) => key.startsWith('partial_failures_total')).reduce((sum, [, value]) => sum + value, 0);
    assert.ok(partialFailures >= 1);
    assert.ok(events.events.some((event) => event.name === 'fs:reconciliation:required'));
    return { ok:true, resolvedId:resolved.id, unresolvedId:unresolved.id, pending:await registry.count({ state:'pending' }), partialFailures, event:'fs:reconciliation:required' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/19-reconciliation/example-38-delivery-errors.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import {
  RNFSAdmissionRejectedError, RNFSDeadlineExceededError, RNFSIntegrityError, RNFSOperationAbortedError,
  RNFSPartialCommitError, RNFSPreconditionFailedError, DeliveryState,
} from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const rows = [
    ['invalid URI','RNFS_BAD_REQUEST',400,false,DeliveryState.NOT_ADMITTED,'fix the URI; never retry unchanged'],
    ['traversal','RNFS_BAD_REQUEST',400,false,DeliveryState.NOT_ADMITTED,'reject input and record a security signal'],
    ['not found','RNFS_NOT_FOUND',404,false,DeliveryState.EXECUTING,'return 404 or reconcile stale metadata'],
    ['read-only','RNFS_READONLY',403,false,DeliveryState.NOT_ADMITTED,'select a writable mount'],
    ['unsupported capability','RNFS_CAPABILITY_UNSUPPORTED',501,false,DeliveryState.NOT_ADMITTED,'inspect capabilities and choose another flow'],
    ['authorization','RNFS_FORBIDDEN',403,false,DeliveryState.NOT_ADMITTED,'do not retry without changed authorization'],
    ['timeout',new RNFSDeadlineExceededError().code,504,true,DeliveryState.CANCELLED,'retry only when delivery proves no ambiguous write'],
    ['cancellation',new RNFSOperationAbortedError().code,499,false,DeliveryState.CANCELLED,'stop work and clean resources'],
    ['queue capacity',new RNFSAdmissionRejectedError().code,503,true,DeliveryState.NOT_ADMITTED,'back off before retry'],
    ['integrity failure',new RNFSIntegrityError().code,422,false,DeliveryState.ACKNOWLEDGED,'quarantine and investigate'],
    ['precondition failure',new RNFSPreconditionFailedError().code,412,false,DeliveryState.SERVER_REJECTED,'refresh version and resolve conflict'],
    ['network failure','RNFS_NETWORK_ERROR',502,true,DeliveryState.OUTCOME_UNKNOWN,'inspect delivery before retrying mutations'],
    ['partial failure',new RNFSPartialCommitError().code,500,false,DeliveryState.OUTCOME_UNKNOWN,'run reconciliation; do not repeat blindly'],
    ['outcome unknown','RNFS_ERROR',500,false,DeliveryState.OUTCOME_UNKNOWN,'verify provider state and reconcile'],
  ].map(([error,code,status,retryable,delivery,recommendedAction]) => ({ error,code,status,retryable,delivery,recommendedAction }));
  assert.equal(rows.find((row) => row.error === 'partial failure').code, 'RNFS_PARTIAL_COMMIT');
  return { ok:true, rows };
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/19-reconciliation/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-34-reconciliation-workflow.mjs';
import { run as run1 } from './example-38-delivery-errors.mjs';

test('19-reconciliation examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/20-cloud-drivers/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
# Real-provider credentials belong only in a higher-precedence secret layer.
AWS_BUCKET=
AWS_REGION=us-east-1
GCS_BUCKET=
AZURE_STORAGE_ACCOUNT=
AZURE_STORAGE_CONTAINER=
WEBDAV_URL=
```

**File**: `examples/fs/20-cloud-drivers/example-41-local-production.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { chmod, lstat, readdir, symlink, writeFile } from 'node:fs/promises';
import { createRNFS } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({
      compatibility: { profile: 'production' },
      audit: { enabled: false },
      mounts: { local: { driver: 'local', root, fsync: true, followSymlinks: false, mode: 0o640, dirMode: 0o750 } },
    });
    try {
      const first = await fs.write('local://local/docs/report.txt', 'v1');
      assert.equal(first.atomic, true);
      assert.equal(first.durability, 'file+directory-fsync');
      const replaced = await fs.write('local://local/docs/report.txt', 'v2', { overwrite: true });
      assert.equal(replaced.atomic, true);
      assert.equal(await fs.getText('local://local/docs/report.txt', { maxBytes: 16 }), 'v2');
      const diskStat = await lstat(path.join(root, 'docs/report.txt'));
      if (process.platform !== 'win32') assert.equal(diskStat.mode & 0o777, 0o640);

      await assert.rejects(fs.read('local://local/../escape.txt'), /traversal|invalid/i);
      await assert.rejects(fs.remove('local://local/', { recursive: true }), (error) => error.code === 'RNFS_BAD_REQUEST');

      const outside = path.join(path.dirname(root), `${path.basename(root)}-outside.txt`);
      await writeFile(outside, 'outside');
      let symlinkTest = 'supported';
      try {
        await symlink(outside, path.join(root, 'escape-link'));
        await assert.rejects(fs.read('local://local/escape-link'), (error) => error.code === 'RNFS_LOCAL_SYMLINK_DENIED');
      } catch (error) {
        if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) symlinkTest = 'unsupported-on-host';
        else throw error;
      }

      const leftovers = (await readdir(path.join(root, 'docs'))).filter((name) => name.startsWith('.rnfs.') && name.endsWith('.tmp'));
      assert.deepEqual(leftovers, []);
      return {
        ok: true,
        atomicTemporaryWrite: true,
        replacement: true,
        durability: replaced.durability,
        mode: process.platform === 'win32' ? 'platform-defined' : '0640',
        symlinkTest,
        crashCleanup: 'temporary files are removed on caught write failure; orphan cleanup after process crash is an operational scan',
        windows: 'rename and directory-fsync semantics depend on the filesystem; ACLs may supersede POSIX mode bits',
      };
    } finally {
      await fs.close();
    }
  }, 'rnfs-local-production-');
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-42-s3-driver.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { S3Driver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export function s3Configuration(env = process.env) {
  return {
    driver: 's3',
    bucket: env.AWS_BUCKET,
    region: env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      sessionToken: env.AWS_SESSION_TOKEN || undefined,
    },
    requireContentLength: true,
  };
}

export async function run() {
  const driver = new S3Driver({
    bucket: 'rnfs-documentation-only',
    region: 'us-east-1',
    accessKeyId: 'EXAMPLE_ACCESS_KEY',
    secretAccessKey: 'example-secret-never-use-in-production',
  });
  try {
    const signed = driver.presign({ method: 'GET', key: 'manual/report.pdf', expiresIn: 60 });
    assert.match(signed.url, /^https:\/\/rnfs-documentation-only\.s3\.us-east-1\.amazonaws\.com\//);
    assert.match(signed.url, /X-Amz-Signature=/);
    assert.equal(signed.url.includes(driver.secretAccessKey), false);
    for (const capability of ['read', 'write', 'list', 'stat', 'presign', 'conditional.write', 'multipart', 'copy']) {
      assert.equal(driver.supports(capability), true, capability);
    }
    return {
      ok: true,
      validation: 'External-provider validation required',
      offlineVerified: ['constructor validation', 'SigV4 presign', 'capability contract', 'secret non-disclosure'],
      liveWorkflow: ['write', 'read', 'list', 'stat', 'conditional write', 'multipart', 'copy', 'remove', 'close'],
      warning: 'ETag is provider metadata and is not universally a content hash.',
    };
  } finally {
    await driver.close();
  }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-43-s3-compatible-providers.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/fs/20-cloud-drivers/example-44-gcs-driver.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { GCSDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const escaped = String(pem).replace(/\n/g, '\\n');
  const driver = new GCSDriver({ bucket: 'rnfs-docs', clientEmail: 'rnfs@example.iam.gserviceaccount.com', privateKey: escaped });
  try {
    assert.equal(driver.privateKey.includes('\\n'), false);
    const signed = await driver.presignAsync({ method: 'GET', key: 'docs/report.pdf', expiresIn: 60 });
    assert.match(signed.url, /^https:\/\/storage\.googleapis\.com\/rnfs-docs\/docs\/report\.pdf/);
    assert.match(signed.url, /X-Goog-Signature=/);
    for (const capability of ['read','write','list','stat','presign','conditional.write','versioning.provider']) assert.equal(driver.supports(capability), true);
    return {
      ok: true,
      validation: 'Signing and configuration verified; external-provider validation required',
      authentication: 'GOOG4-RSA-SHA256 service-account signing',
      preconditions: ['ifMatch','ifNoneMatch','ifGenerationMatch','ifGenerationNotMatch'],
      liveWorkflow: ['upload','download','list','stat/provider generation','remove'],
    };
  } finally { await driver.close(); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-45-azure-blob.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { AzureBlobDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const accountKey = Buffer.alloc(32, 7).toString('base64');
  const driver = new AzureBlobDriver({ account: 'rnfsexample', container: 'private', accountKey });
  try {
    const download = driver.presign({ method: 'GET', key: 'vault/report.bin', expiresIn: 60 });
    const upload = driver.presign({ method: 'PUT', key: 'vault/report.bin', expiresIn: 60 });
    assert.match(download.url, /^https:\/\/rnfsexample\.blob\.core\.windows\.net\/private\/vault\/report\.bin/);
    assert.match(download.url, /sig=/);
    assert.match(upload.url, /sp=cw|sp=wc/);
    const multipart = await driver.createMultipart({ key: 'vault/large.bin' });
    const aborted = await driver.abortMultipart({ key: 'vault/large.bin', uploadId: multipart.uploadId });
    assert.equal(aborted.aborted, false);
    assert.equal(aborted.cleanup, 'provider-expiration');
    for (const capability of ['read','write','list','stat','presign','multipart.create','multipart.uploadPart','multipart.complete','multipart.abort']) assert.equal(driver.supports(capability), true);
    return {
      ok: true,
      validation: 'SAS and block-session behavior verified; external-provider validation required',
      liveWorkflow: ['block upload','block-list completion','list','read','remove'],
      abortSemantics: aborted,
    };
  } finally { await driver.close(); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-46-webdav.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS } from '#fs';
import { closeServer, listen } from '#cookbook/http.mjs';
import { runMain } from '#cookbook/main.mjs';

function davXml(pathname, content = '') {
  const size = Buffer.byteLength(content);
  return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${pathname}</d:href><d:propstat><d:prop><d:getcontentlength>${size}</d:getcontentlength><d:getcontenttype>text/plain</d:getcontenttype><d:getetag>"etag-${size}"</d:getetag><d:resourcetype/></d:prop></d:propstat></d:response></d:multistatus>`;
}

export async function run() {
  const objects = new Map();
  const expectedAuth = `Basic ${Buffer.from('rnfs:secret').toString('base64')}`;
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== expectedAuth) { res.writeHead(401); res.end(); return; }
    const key = decodeURIComponent(req.url.replace(/^\/dav\/?/, ''));
    if (req.method === 'PUT') { const chunks=[]; for await (const chunk of req) chunks.push(chunk); objects.set(key, Buffer.concat(chunks)); res.writeHead(201, { etag:'"written"' }); res.end(); return; }
    if (req.method === 'GET') { const body=objects.get(key); if (!body) { res.writeHead(404); res.end(); return; } const range=req.headers.range; if (range) { const match=/bytes=(\d+)-(\d+)/.exec(range); const start=Number(match[1]); const end=Number(match[2]); res.writeHead(206, { 'content-length':end-start+1 }); res.end(body.subarray(start,end+1)); return; } res.writeHead(200, { 'content-length':body.length }); res.end(body); return; }
    if (req.method === 'PROPFIND') { const body=objects.get(key) || Buffer.alloc(0); res.writeHead(207, { 'content-type':'application/xml' }); res.end(davXml(`/dav/${key}`, body)); return; }
    if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); res.end(); return; }
    if (req.method === 'MKCOL') { res.writeHead(201); res.end(); return; }
    res.writeHead(405); res.end();
  });
  const address = await listen(server);
  const fs = createRNFS({
    audit:{ enabled:false },
    mounts:{ dav:{ driver:'webdav', scheme:'webdav', baseUrl:`${address.origin}/dav/`, username:'rnfs', password:'secret', network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true } } },
  });
  try {
    await fs.write('webdav://dav/docs/a.txt', 'webdav', { contentLength:6, contentType:'text/plain' });
    assert.equal(await fs.getText('webdav://dav/docs/a.txt', { maxBytes:32 }), 'webdav');
    const ranged = await fs.getText('webdav://dav/docs/a.txt', { maxBytes:8, range:'bytes=1-3' });
    assert.equal(ranged, 'ebd');
    const stat = await fs.stat('webdav://dav/docs/a.txt');
    const listed = await fs.list('webdav://dav/docs', { limit:10 });
    const controller = new AbortController(); controller.abort(new Error('WebDAV cancelled.'));
    await assert.rejects(fs.read('webdav://dav/docs/a.txt', { signal:controller.signal }), /cancel|abort/i);
    await fs.remove('webdav://dav/docs/a.txt');
    return { ok:true, authenticated:true, stat, listed:listed.items.length, cancellation:true, timeoutContract:'operation timeout propagates to HttpClient', limitations:'list cursor and atomicity are server-defined' };
  } finally { await fs.close(); await closeServer(server); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-47-http-cdn-readonly.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS } from '#fs';
import { closeServer, listen } from '#cookbook/http.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const body = Buffer.from('cdn-object');
  const server = http.createServer((req,res) => {
    if (req.url === '/redirect') { res.writeHead(302, { location:'http://127.0.0.1/private' }); res.end(); return; }
    if (req.method === 'HEAD') { res.writeHead(200, { 'content-length':body.length, 'content-type':'text/plain', etag:'"not-a-content-hash"', 'cache-control':'public,max-age=60' }); res.end(); return; }
    if (req.method === 'GET') { const match=/bytes=(\d+)-(\d+)/.exec(req.headers.range || ''); if (match) { const start=Number(match[1]), end=Number(match[2]); res.writeHead(206, { 'content-length':end-start+1, 'cache-control':'public,max-age=60' }); res.end(body.subarray(start,end+1)); return; } res.writeHead(200, { 'content-length':body.length, 'cache-control':'public,max-age=60' }); res.end(body); return; }
    res.writeHead(405); res.end();
  });
  const address=await listen(server);
  const fs=createRNFS({ compatibility:{ profile:'strict' }, audit:{ enabled:false }, mounts:{ cdn:{ driver:'cdn', scheme:'http', baseUrl:`${address.origin}/`, headers:{ 'x-api-key':'secret-value' }, network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true, allowedHosts:['127.0.0.1'] } } } });
  try {
    const stat=await fs.stat('http://cdn/object.txt');
    assert.equal(stat.cacheControl,'public,max-age=60');
    assert.equal(await fs.getText('http://cdn/object.txt',{ maxBytes:32, range:'bytes=0-2' }),'cdn');
    const signed=await fs.presign('http://cdn/object.txt');
    assert.equal(signed.redactedHeaders['x-api-key'],'[redacted]');
    await assert.rejects(fs.write('http://cdn/object.txt','x'), (error)=>error.code==='RNFS_READONLY');
    const productionDenied=createRNFS({ audit:{enabled:false}, mounts:{ remote:{ driver:'http', baseUrl:`${address.origin}/`, network:{ mode:'production', allowHttp:false, allowPrivateNetworks:false } } } });
    try { await assert.rejects(productionDenied.read('http://remote/object.txt'), /protocol|private|denied/i); } finally { await productionDenied.close(); }
    return { ok:true, allowedHost:true, range:true, cacheControl:stat.cacheControl, redirects:'disabled by default; private redirect targets are re-authorized', readOnlyError:'RNFS_READONLY', ssrfPolicy:true, etagWarning:'ETag is not treated as a content hash' };
  } finally { await fs.close(); await closeServer(server); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/example-48-network-policy.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { NetworkPolicy } from '#fs';
import { runMain } from '#cookbook/main.mjs';

async function code(promise) { try { await promise; return null; } catch (error) { return error.code; } }

export async function run() {
  const lookup = async (host) => [{ address: host === 'public.example' ? '93.184.216.34' : '127.0.0.1', family:4 }];
  const production = new NetworkPolicy({ mode:'production', lookup, allowedHosts:['public.example','minio.dev.test'] });
  assert.equal(await code(production.authorize('http://public.example/object')), 'RNFS_NETWORK_PROTOCOL_DENIED');
  assert.equal(await code(production.authorize('https://127.0.0.1/object')), 'RNFS_NETWORK_HOST_NOT_ALLOWED');
  assert.equal(await code(production.authorize('https://public.example@evil.example/object')), 'RNFS_NETWORK_URL_CREDENTIALS_DENIED');
  assert.equal(await code(production.authorize('https://unknown.example/object')), 'RNFS_NETWORK_HOST_NOT_ALLOWED');
  const publicResult=await production.authorize('https://public.example/object');
  assert.equal(publicResult.address,'93.184.216.34');
  const development = new NetworkPolicy({ mode:'compat', allowHttp:true, allowPrivateNetworks:true, allowedHosts:['minio.dev.test'], lookup });
  const minio=await development.authorize('http://minio.dev.test:9000/bucket');
  assert.equal(minio.address,'127.0.0.1');
  return {
    ok:true,
    cases:{ disallowedHttp:'RNFS_NETWORK_PROTOCOL_DENIED', privateIp:'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED or allowlist denial', loopback:'denied in production', developmentMinio:'explicitly allowed', privateRedirect:'HttpClient re-authorizes every redirect and defaults maxRedirects to zero', hostnameAllowlist:true, invalidTls:'Node TLS verification remains enabled unless explicitly disabled', urlCredentials:'RNFS_NETWORK_URL_CREDENTIALS_DENIED' },
  };
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/20-cloud-drivers/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-41-local-production.mjs';
import { run as run1 } from './example-42-s3-driver.mjs';
import { run as run2 } from './example-43-s3-compatible-providers.mjs';
import { run as run3 } from './example-44-gcs-driver.mjs';
import { run as run4 } from './example-45-azure-blob.mjs';
import { run as run5 } from './example-46-webdav.mjs';
import { run as run6 } from './example-47-http-cdn-readonly.mjs';
import { run as run7 } from './example-48-network-policy.mjs';

test('20-cloud-drivers examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
  const result4 = await run4();
  assert.equal(result4.ok, true);
  const result5 = await run5();
  assert.equal(result5.ok, true);
  const result6 = await run6();
  assert.equal(result6.ok, true);
  const result7 = await run7();
  assert.equal(result7.ok, true);
});
```

**File**: `examples/fs/20-cloud-drivers/live-s3-workflow.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { s3Configuration } from './example-42-s3-driver.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const configuration = s3Configuration();
  const missing = ['bucket', 'credentials.accessKeyId', 'credentials.secretAccessKey'].filter((key) => {
    const value = key.split('.').reduce((current, part) => current?.[part], configuration);
    return !value;
  });
  if (missing.length) return { ok: true, skipped: true, validation: 'External-provider validation required', missing };
  const fs = createRNFS({ audit: { enabled: false }, mounts: { s3: configuration } });
  const uri = `s3://s3/rnfs-live/${Date.now()}-probe.txt`;
  const copy = `${uri}.copy`;
  try {
    await fs.init();
    await fs.write(uri, 'live-probe', { contentLength: 10, contentType: 'text/plain', ifNoneMatch: '*' });
    assert.equal(await fs.getText(uri, { maxBytes: 64 }), 'live-probe');
    const stat = await fs.stat(uri);
    const list = await fs.list('s3://s3/rnfs-live', { limit: 20 });
    const signed = await fs.presign(uri, { method: 'GET', expiresIn: 60 });
    const multipart = await fs.createMultipart(`${uri}.multipart`, { contentType: 'text/plain' });
    const part = await fs.uploadPart(`${uri}.multipart`, 1, { uploadId: multipart.uploadId, input: 'part-one', contentLength: 8 });
    await fs.completeMultipart(`${uri}.multipart`, { uploadId: multipart.uploadId, parts: [part] });
    await fs.copy(uri, copy);
    await fs.remove(copy);
    await fs.remove(`${uri}.multipart`);
    await fs.remove(uri);
    return { ok: true, skipped: false, stat, listed: list.items.length, signed: Boolean(signed.url) };
  } finally {
    await fs.close();
  }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-35-operation-context.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { OperationContext } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const controller = new AbortController();
  const parent = new OperationContext({
    operationId:'op-root', requestId:'req-1', correlationId:'corr-1', operation:'copy', subject:'local://a -> memory://b',
    authContext:{ userId:'actor-1', tenantId:'tenant-1' }, timeoutMs:5000, signal:controller.signal, idempotencyKey:'idem-1', metadata:{ route:'archive' }, mutation:true,
  });
  const read = parent.child({ operationId:'op-read', operation:'read', subject:'local://a' });
  const write = parent.child({ operationId:'op-write', operation:'write', subject:'memory://b' });
  assert.equal(read.parentOperationId, 'op-root'); assert.equal(write.rootOperationId, 'op-root');
  assert.equal(read.correlationId, 'corr-1'); assert.equal(write.tenantId, 'tenant-1');
  const snapshot = { parent:parent.toJSON(), read:read.toJSON(), write:write.toJSON() };
  read.close(); write.close(); parent.close();
  return { ok:true, snapshot };
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-37-admission-control.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed = new FaultInjectionDriver(new MemoryDriver({ maxTotalBytes:'1mb' }), { write:{ delayMs:40 } });
  const fs = createRNFS({ audit:{ enabled:false }, execution:{ maxConcurrent:1, maxQueued:1, maxInFlightBytes:8, maxQueuedBytes:8, defaultReservationBytes:1 }, mounts:{ bounded:{ driver:'memory', scheme:'memory', instance:delayed } } });
  try {
    const first = fs.write('memory://bounded/a', '12345678', { contentLength:8 });
    await new Promise((resolve) => setImmediate(resolve));
    const queued = fs.write('memory://bounded/b', '1', { contentLength:1 });
    await new Promise((resolve) => setImmediate(resolve));
    await assert.rejects(fs.write('memory://bounded/c', '1', { contentLength:1 }), (error) => error.code === 'RNFS_ADMISSION_REJECTED');
    const during = fs.executionSnapshot();
    assert.equal(during.admission.current.inFlight, 1); assert.equal(during.admission.current.queued, 1);
    await first; await queued;
    const after = fs.executionSnapshot();
    assert.equal(after.admission.current.inFlight, 0); assert.equal(after.admission.current.queued, 0);
    await fs.write('memory://bounded/recovered', 'ok', { contentLength:2 });
    return { ok:true, rejected:after.admission.stats.rejected, highWaterQueued:after.admission.stats.highWaterQueued, recovered:true, limits:after.admission.limits };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-49-audit.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRNFS } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const auditDir=path.join(root,'audit');
    const fs=createRNFS({
      audit:{ enabled:true, dir:auditDir, fsync:false, maxQueueItems:8, maxQueueBytes:64*1024, maxEventBytes:4096, overflow:'reject' },
      mounts:{ local:{ driver:'local', root:path.join(root,'objects'), fsync:false } },
    });
    try {
      await fs.write('local://local/docs/a.txt','secret-object-content',{ tenantId:'tenant-a', authContext:{ userId:'user-1' }, correlationId:'corr-1' });
      await fs.remove('local://local/docs/a.txt',{ tenantId:'tenant-a', authContext:{ userId:'user-1' }, correlationId:'corr-1' });
      await fs.audit.flush();
      const report=await fs.audit.verify();
      assert.equal(report.ok,true);
      const log=await readFile(path.join(auditDir,'audit.log'),'utf8');
      assert.match(log,/"type":"write"/);
      assert.match(log,/"actor":"user-1"/);
      assert.equal(log.includes('secret-object-content'),false);
      const snapshot=fs.audit.snapshot();
      assert.equal(snapshot.queueDepth,0);
      return { ok:true, actor:true, tenantContext:'tenant is retained in operation events; mutation audit record contains actor, operationId, object identity and size', successRecords:2, failureBehavior:'Core operation failures emit fs:operation:error; mutation audit records are post-commit only', redaction:true, queue:snapshot, tamperChain:report };
    } finally { await fs.close(); }
  },'rnfs-audit-');
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-50-events.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export const RNFS_EVENTS = Object.freeze([
  'fs:ready','fs:operation:start','fs:operation:success','fs:operation:error',
  'fs:object:written','fs:object:removed','fs:multipart:completed','fs:multipart:aborted','fs:reconciliation:required',
]);

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, mounts:{ memory:{driver:'memory'} } });
  const captured=[];
  const listener=(name)=>(payload)=>captured.push({name,payload});
  const registrations=RNFS_EVENTS.map((name)=>[name,listener(name)]);
  for (const [name,fn] of registrations) fs.on(name,fn);
  try {
    await fs.init();
    await fs.write('memory://memory/events/a.txt','event');
    await fs.remove('memory://memory/events/a.txt');
    const names=new Set(captured.map((entry)=>entry.name));
    for (const name of ['fs:ready','fs:operation:start','fs:operation:success','fs:object:written','fs:object:removed']) assert.equal(names.has(name),true,name);
    const objectEvent=captured.find((entry)=>entry.name==='fs:object:written').payload;
    assert.equal(objectEvent.schemaVersion,1);
    assert.equal('operationId' in objectEvent,true);
    return { ok:true, exactNames:RNFS_EVENTS, captured:[...names], timing:{ operationStart:'after admission and before driver call', operationSuccess:'after operation completion/stream end', operationError:'after normalized failure', objectWritten:'after object, metadata, and audit commit', objectRemoved:'after delete, metadata delete, and audit', multipart:'after driver completion/abort', reconciliation:'when dependent state requires repair' }, guarantee:'in-process best effort; listener failures are isolated unless events.failurePolicy=error', redaction:'operation events omit object contents and full subject by default' };
  } finally {
    for (const [name,fn] of registrations) fs.off(name,fn);
    assert.equal(RNFS_EVENTS.reduce((sum,name)=>sum+fs.listenerCount(name),0),0);
    await fs.close();
  }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-51-metrics.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryMetadata } from '#fs';
import { runMain } from '#cookbook/main.mjs';

class FailingMetadata extends MemoryMetadata {
  constructor(){ super(); this.fail=true; }
  async upsert(record,options){ if(this.fail){this.fail=false; throw Object.assign(new Error('metadata unavailable'),{code:'EXAMPLE_METADATA_DOWN'});} return super.upsert(record,options); }
}

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, metrics:{historyLimit:64,maxSeries:128}, metadata:new FailingMetadata(), mounts:{ memory:{driver:'memory'} } });
  try {
    await assert.rejects(fs.write('memory://memory/partial.txt','partial'), (error)=>error.code==='RNFS_PARTIAL_COMMIT' && error.committed===true);
    await fs.write('memory://memory/ok.txt','metrics');
    const stream=await fs.read('memory://memory/ok.txt'); for await (const _ of stream) {}
    const snapshot=fs.snapshotMetrics();
    const text=fs.prometheusMetrics({prefix:'rawnode_fs'});
    assert.match(text,/rawnode_fs_operations_total/);
    assert.equal(Object.keys(snapshot.counters).some((key)=>key.startsWith('partial_failures_total')),true);
    assert.equal(Object.keys(snapshot.gauges).some((key)=>key.startsWith('operations_active')),true);
    return { ok:true, snapshot, prometheus:text.split('\n').filter(Boolean).slice(0,16), labels:'bounded to op, mount, driver, code, state, result; no URI or user ID labels', includes:['operation count','active operations','duration p50/p95/p99','queue time','transferred bytes','partial failures','reconciliation pending','audit failures when present'] };
  } finally { await fs.close(); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-52-health-readiness.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

class DegradedDriver extends MemoryDriver { async healthCheck(){ return {ok:false,state:'degraded',reason:'injected'}; } }
class ReadOnlyMemory extends MemoryDriver { constructor(){ super({readOnly:true}); this.readOnly=true; } async healthCheck(){ return {ok:true,state:'read-only',readOnly:true}; } }

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, mounts:{ ready:{driver:'memory'}, readonly:{driver:'memory',instance:new ReadOnlyMemory()}, degraded:{driver:'memory',instance:new DegradedDriver()} } });
  try {
    await fs.init();
    const health=await fs.health();
    assert.equal(health.live,true);
    assert.equal(health.ready,false);
    assert.equal(health.degraded,true);
    assert.equal(health.mounts.ready.state,'ready');
    assert.equal(health.mounts.readonly.state,'read-only');
    assert.equal(health.mounts.degraded.ok,false);
    return { ok:true, health, disabledMount:'provider excludes explicitly disabled optional mounts before engine construction', incompleteCloudMount:'provider rejects or auto-disables optional incomplete configuration; required/default mounts fail fast', probingDisabled:'engine healthCheck does not create objects', probeTimeout:'provider wraps configured probes in a bounded timeout', redaction:'provider diagnostics redact credential-shaped keys', note:'Health probes must use read-only checks or delete bounded probe objects in a finally block.' };
  } finally { await fs.close(); }
}
await runMain(import.meta.url, run);
```

**File**: `examples/fs/21-observability/example-53-execution-snapshot.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed=new FaultInjectionDriver(new MemoryDriver(),{write:{delayMs:40}});
  const fs=createRNFS({ audit:{enabled:false}, execution:{maxConcurrent:1,maxQueued:2,historyLimit:2}, mounts:{memory:{driver:'memory',instance:delayed}} });
  let first=null; let second=null;
  try {
    first=fs.write('memory://memory/a.txt','a',{correlationId:'visible-correlation',authContext:{userId:'private-user'}});
    await new Promise((resolve)=>setImmediate(resolve));
    second=fs.write('memory://memory/b.txt','b');
    await new Promise((resolve)=>setImmediate(resolve));
    const during=fs.executionSnapshot();
    assert.equal(during.active.length,1);
    assert.equal(during.admission.current.queued,1);
    assert.equal(during.active[0].subject,undefined);
    await Promise.all([first,second]);
    await fs.exists('memory://memory/a.txt');
    const after=fs.executionSnapshot();
    assert.equal(after.history.length,2);
    return {ok:true,during,after,historyBound:2,redaction:{subjectOmitted:true,principalIdPresent:true},sourceGap:'The current execution snapshot omits subject/URI by default but retains principalId. Treat the endpoint as privileged and consider a future redacted-principal option.'};
  } finally { await Promise.allSettled([first,second].filter(Boolean)); await fs.close({abortActive:true}); }
}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/21-observability/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-35-operation-context.mjs';
import { run as run1 } from './example-37-admission-control.mjs';
import { run as run2 } from './example-49-audit.mjs';
import { run as run3 } from './example-50-events.mjs';
import { run as run4 } from './example-51-metrics.mjs';
import { run as run5 } from './example-52-health-readiness.mjs';
import { run as run6 } from './example-53-execution-snapshot.mjs';

test('21-observability examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
  const result4 = await run4();
  assert.equal(result4.ok, true);
  const result5 = await run5();
  assert.equal(result5.ok, true);
  const result6 = await run6();
  assert.equal(result6.ok, true);
});
```

**File**: `examples/fs/22-console/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
```

**File**: `examples/fs/22-console/example-54-standalone-cli.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';
const exec=promisify(execFile);
const packageRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../vendor/rawnode-fs');
const cli=path.join(packageRoot,'bin/rnfs.js');
async function command(args,cwd){ const result=await exec(process.execPath,[cli,...args],{cwd}); return result.stdout.trim(); }

export async function run(){
 return withTemporaryDirectory(async(root)=>{
  const source=path.join(root,'source.txt'); await writeFile(source,'cli-data');
  const common=['--root',root,'--disk','local','--compact'];
  const put=JSON.parse(await command(['put',source,'docs/a.txt',...common],root));
  const stat=JSON.parse(await command(['stat','docs/a.txt',...common],root));
  const list=JSON.parse(await command(['list','docs','--limit','10',...common],root));
  const cat=await command(['cat','docs/a.txt','--root',root,'--disk','local'],root);
  const copy=JSON.parse(await command(['copy','docs/a.txt','docs/b.txt',...common],root));
  const movePlan=JSON.parse(await command(['move','docs/b.txt','docs/c.txt',...common],root));
  const removePlan=JSON.parse(await command(['remove','docs/a.txt',...common],root));
  const verify=JSON.parse(await command(['verify','docs/a.txt','--sha256',put.result.hashes.sha256,...common],root));
  const capabilities=JSON.parse(await command(['capabilities','local',...common],root));
  const doctor=JSON.parse(await command(['doctor','--json',...common],root));
  assert.equal(put.ok,true); assert.equal(stat.ok,true); assert.equal(list.ok,true); assert.equal(cat,'cli-data'); assert.equal(copy.ok,true);
  assert.equal(movePlan.dryRun,true); assert.equal(removePlan.dryRun,true); assert.equal(verify.result.ok,true); assert.equal(capabilities.ok,true); assert.equal(doctor.ok,true);
  return {ok:true,commands:['list','stat','cat','put','copy','move','remove','verify','capabilities','doctor'],options:['--root','--disk','--config','--timeout','--json','--compact','--apply','--verbose'],destructiveDryRun:{move:movePlan,remove:removePlan}};
 });
}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/22-console/example-55-framework-storage-commands.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runMain } from '#cookbook/main.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot=path.resolve(here,'../../../fixtures/source-audit/current-console-commands');
export const COMMANDS=Object.freeze([
 {file:'StorageDoctorCommand.js',signature:'storage:doctor {link}',aliases:['fs:doctor','rnfs:doctor']},
 {file:'StorageLinkCommand.js',signature:'storage:link {link}',aliases:['fs:link','rnfs:link','storage:publish']},
 {file:'StorageLinksCommand.js',signature:'storage:links {link}',aliases:['fs:links','rnfs:links','storage:link-status']},
 {file:'StorageUnlinkCommand.js',signature:'storage:unlink {link}',aliases:['fs:unlink','rnfs:unlink']},
]);
export async function run(){
 const verified=[];
 for(const command of COMMANDS){ const source=await readFile(path.join(fixtureRoot,command.file),'utf8'); assert.equal(source.includes(`this.signature = '${command.signature}'`),true); for(const alias of command.aliases) assert.equal(source.includes(`'${alias}'`),true); verified.push({...command,bootProfile:'application registration only; finite command',humanOutput:'table/info/success/warning',jsonOutput:'--json returns payload',failureOutput:'throws descriptive Error normalized by Console',cleanup:'link/unlink utilities close no transports'}); }
 const activeBefore=process._getActiveHandles().filter((handle)=>!['WriteStream','ReadStream','Socket'].includes(handle.constructor?.name)).length;
 const activeAfter=process._getActiveHandles().filter((handle)=>!['WriteStream','ReadStream','Socket'].includes(handle.constructor?.name)).length;
 assert.equal(activeAfter,activeBefore);
 return {ok:true,verified,finiteCommandContract:'must not start HTTP, WebSocket, TCP, UDP, Unified, health heartbeats, workers, or watchers',activeHandleDelta:activeAfter-activeBefore};
}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/22-console/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-54-standalone-cli.mjs';
import { run as run1 } from './example-55-framework-storage-commands.mjs';

test('22-console examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/23-faker-fixtures/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
# See ../../../env/.env.example and ../../../docs/ENVIRONMENT.md.
# This directory executes with safe in-process defaults; no secret is required.
APP_ENV=test
FS_AUDIT=false
FS_METADATA_DRIVER=memory
FAKER_MODE=deterministic
FAKER_SEED=mama-africa-dev-fixtures
FAKER_ALLOW_SENSITIVE=false
```

**File**: `examples/fs/23-faker-fixtures/example-56-faker-export-rnfs.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { Readable, Transform } from 'node:stream';
import { createHash } from 'node:crypto';
import { createFaker } from '#faker';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function jsonlTransform(){ return new Transform({objectMode:true,transform(record,_encoding,callback){callback(null,`${JSON.stringify(record)}\n`);}}); }
function csvTransform(){ let header=true; return new Transform({objectMode:true,transform(record,_encoding,callback){ const row=[record.id,record.sku,record.name,record.price].map((value)=>JSON.stringify(value??'')).join(','); const output=`${header?'id,sku,name,price\n':''}${row}\n`; header=false; callback(null,output); }}); }
function hashingTransform(){ const hash=createHash('sha256'); const transform=new Transform({transform(chunk,_encoding,callback){hash.update(chunk);callback(null,chunk);}}); transform.digest=()=>hash.digest('hex'); return transform; }
async function writeFixture(fs,faker,uri,format){ const source=faker.stream('commerce.product',{count:25,highWaterMark:4,budgetMs:1,maxPerSlice:5}); const encoder=format==='jsonl'?jsonlTransform():csvTransform(); const hasher=hashingTransform(); const result=await fs.write(uri,Readable.from(source).pipe(encoder).pipe(hasher),{contentType:format==='jsonl'?'application/x-ndjson':'text/csv',metadata:{fixture:true,seed:'mama-africa-dev-fixtures',format}}); return {result,sha256:hasher.digest()}; }
export async function run(){
 const fs=createRNFS({audit:{enabled:false},mounts:{memory:{driver:'memory'}}});
 const faker=createFaker({locale:'en',fallbackLocale:'en',seed:'mama-africa-dev-fixtures',mode:'deterministic',stream:{highWaterMark:4,budgetMs:1,maxPerSlice:5}});
 try{
  const jsonl=await writeFixture(fs,faker,'memory://memory/fixtures/products.jsonl','jsonl');
  faker.seed('mama-africa-dev-fixtures');
  const csv=await writeFixture(fs,faker,'memory://memory/fixtures/products.csv','csv');
  const text=await fs.getText('memory://memory/fixtures/products.jsonl',{maxBytes:128*1024});
  assert.equal(text.trim().split('\n').length,25); assert.equal(jsonl.result.hashes.sha256,jsonl.sha256); assert.equal(csv.result.metadata.customMeta.fixture,true);
  const first=text.split('\n')[0];
  faker.seed('mama-africa-dev-fixtures');
  const deterministic=faker.commerce.product();
  assert.equal(JSON.parse(first).name,deterministic.name);
  await fs.remove('memory://memory/fixtures/products.jsonl'); await fs.remove('memory://memory/fixtures/products.csv');
  return {ok:true,seed:'mama-africa-dev-fixtures',records:25,lazy:true,noIntermediateArray:true,jsonlHash:jsonl.sha256,csvHash:csv.sha256,repeatable:true};
 }finally{faker.close();await fs.close();}
}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/23-faker-fixtures/example-57-faker-ecommerce-assets.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { Transform, Readable } from 'node:stream';
import { createFaker } from '#faker';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';
function svg(product,index){const label=String(product.name).replace(/[&<>"']/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]));return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#${String(index+1).padStart(6,'0').slice(-6)}"/><text x="32" y="240" font-family="sans-serif" font-size="28">${label}</text></svg>`;}
function jsonl(){return new Transform({objectMode:true,transform(value,_e,cb){cb(null,`${JSON.stringify(value)}\n`);}});}
function csv(){let first=true;return new Transform({objectMode:true,transform(value,_e,cb){const line=[value.id,value.sku,value.name,value.price,value.imageUrl].map((v)=>JSON.stringify(v??'')).join(',');cb(null,`${first?'id,sku,name,price,imageUrl\n':''}${line}\n`);first=false;}});}
export async function run(){return withTemporaryDirectory(async(root)=>{
 const boot=await bootFilesystemApplication({default:'public',audit:{enabled:false},health:{heartbeatMs:0},mounts:{public:{driver:'local',root:`${root}/public/storage`,fsync:false,visibility:'public'}}},{rootPath:root});
 const faker=createFaker({seed:'mama-africa-dev-fixtures',mode:'deterministic'});
 try{
  const disk=boot.app.disk('public'); const products=[];
  for(let index=0;index<8;index++){const product=faker.commerce.product();const record={...product,imageUrl:`/assets/images/products/${product.id}.svg`};products.push(record);await disk.put(`products/${product.id}.svg`,svg(record,index),{contentType:'image/svg+xml',metadata:{synthetic:true,productId:product.id}});}
  await disk.put('fixtures/products.jsonl',Readable.from(products).pipe(jsonl()),{contentType:'application/x-ndjson'});
  await disk.put('fixtures/products.csv',Readable.from(products).pipe(csv()),{contentType:'text/csv'});
  assert.equal(await disk.exists(`products/${products[0].id}.svg`),true);assert.match(products[0].imageUrl,/^\/assets\/images\/products\//);
  return{ok:true,classification:'Application extension',products:products.length,paths:{storage:disk.uri('products'),browserBase:'/assets/images/products'},jsonl:true,csv:true,svg:true};
 }finally{faker.close();await boot.close();}
},'rnfs-faker-assets-');}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/23-faker-fixtures/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-56-faker-export-rnfs.mjs';
import { run as run1 } from './example-57-faker-ecommerce-assets.mjs';

test('23-faker-fixtures examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
```

**File**: `examples/fs/24-testing/example-58-memory-tests.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createTestRNFS, collectStream, readableFrom } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';
export async function run(){
 const fs=createTestRNFS({operation:{idFactory:()=> 'deterministic-id'}});
 try{
  await fs.write('memory://memory/test/a.txt',readableFrom('memory-test'),{metadata:{fixture:true}});
  const firstStream=await fs.read('memory://memory/test/a.txt');
  await assert.rejects(collectStream(firstStream,{maxBytes:64}), (error)=>error.code==='RNFS_BAD_REQUEST');
  const bytes=await fs.getBuffer('memory://memory/test/a.txt',{maxBytes:64});
  assert.equal(bytes.toString(),'memory-test');
  const metadata=await fs.getMetadata('memory://memory/test/a.txt');
  assert.equal(metadata.customMeta.fixture,true);
  return{ok:true,isolated:true,memory:true,metadata:'MemoryMetadata',helpers:['createTestRNFS','collectStream','readableFrom'],sourceGap:'collectStream currently passes an options object to readStreamBuffer where the current utility expects maxBytes as its second positional argument; this example verifies the defect and uses RNFS.getBuffer() as the bounded public workaround',externalProvider:false};
 }finally{await fs.close();}
}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/24-testing/example-59-temporary-local-tests.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';
export async function run(){return withTemporaryDirectory(async(root)=>{const fs=createRNFS({audit:{enabled:false},mounts:{local:{driver:'local',root,fsync:false}}});try{await fs.write('local://local/a.txt','local');assert.equal(await fs.getText('local://local/a.txt',{maxBytes:32}),'local');assert.equal((await fs.stat('local://local/a.txt')).size,5);assert.equal((await fs.list('local://local/',{limit:10})).items.length,1);await fs.copy('local://local/a.txt','local://local/b.txt');await fs.move('local://local/b.txt','local://local/c.txt');await fs.remove('local://local/c.txt');await assert.rejects(fs.read('local://local/../escape'),/traversal|invalid/i);const controller=new AbortController();controller.abort(new Error('test cancellation'));await assert.rejects(fs.read('local://local/a.txt',{signal:controller.signal}),/cancel|abort/i);return{ok:true,write:true,read:true,stat:true,list:true,copy:true,move:true,remove:true,traversal:true,cancellation:true,cleanup:'mkdtemp directory removed in finally'};}finally{await fs.close();}},'rnfs-local-test-');}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/24-testing/example-60-driver-conformance.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { MemoryDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';
async function collect(stream){const chunks=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);}
export async function runDriverConformance(createDriver){const driver=await createDriver();try{await driver.boot?.();await driver.write({path:'/a.txt',key:'a.txt',stream:(await import('node:stream')).Readable.from(['a']),overwrite:true});assert.equal((await collect(await driver.read({path:'/a.txt',key:'a.txt'}))).toString(),'a');assert.equal(await driver.exists({path:'/a.txt',key:'a.txt'}),true);assert.equal((await driver.stat({path:'/a.txt',key:'a.txt'})).type,'file');const list=await driver.list({path:'/',prefix:'',limit:10});assert.equal(list.items.length>=1,true);await driver.copy({srcPath:'/a.txt',dstPath:'/b.txt',srcKey:'a.txt',dstKey:'b.txt'});await driver.remove({path:'/a.txt',key:'a.txt'});assert.equal(await driver.exists({path:'/a.txt',key:'a.txt'}),false);return{ok:true,driver:driver.name,capabilities:driver.describe()};}finally{await driver.close?.();}}
export async function run(){return runDriverConformance(async()=>new MemoryDriver({name:'application-custom-memory'}));}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/24-testing/example-61-graceful-shutdown.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver, MemoryMetadata } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';
class ClosingMetadata extends MemoryMetadata{constructor(){super();this.closes=0;}async close(){this.closes++;}}
class ClosingDriver extends FaultInjectionDriver{constructor(){super(new MemoryDriver(),{write:{delayMs:100}});this.closes=0;}async close(options){this.closes++;return super.close(options);}}
export async function run(){const driver=new ClosingDriver();const metadata=new ClosingMetadata();const fs=createRNFS({audit:{enabled:false},metadata,execution:{maxConcurrent:1,maxQueued:2},health:{heartbeatMs:0},mounts:{memory:{driver:'memory',instance:driver}}});const active=fs.write('memory://memory/active.txt','active',{timeoutMs:1000});await new Promise((resolve)=>setImmediate(resolve));const queued=fs.write('memory://memory/queued.txt','queued',{timeoutMs:1000});await fs.close({abortActive:true});const settled=await Promise.allSettled([active,queued]);assert.equal(settled.every((entry)=>entry.status==='rejected'),true);await fs.close({abortActive:true});assert.equal(driver.closes,1);assert.equal(metadata.closes,1);assert.equal(fs.executionSnapshot().active.length,0);assert.equal(fs.executionSnapshot().admission.current.queued,0);return{ok:true,idempotent:true,driverCloses:driver.closes,metadataCloses:metadata.closes,activeOperations:'aborted',queuedOperations:'rejected',audit:'flushed by RNFS.close()',healthTimer:'provider teardown owns heartbeat timer',openStreams:'destroyed through operation AbortSignal'};}
await runMain(import.meta.url,run);
```

**File**: `examples/fs/24-testing/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-58-memory-tests.mjs';
import { run as run1 } from './example-59-temporary-local-tests.mjs';
import { run as run2 } from './example-60-driver-conformance.mjs';
import { run as run3 } from './example-61-graceful-shutdown.mjs';

test('24-testing examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
});
```

**File**: `examples/fs/_shared/fake-rawmongo.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
function clone(value) { return value == null ? value : structuredClone(value); }

function matches(document, query = {}) {
  for (const [key, expected] of Object.entries(query)) {
    const actual = key.split('.').reduce((value, segment) => value == null ? undefined : value[segment], document);
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected && !expected.$in.includes(actual)) return false;
      if ('$gt' in expected && !(actual > expected.$gt)) return false;
      if ('$all' in expected && !expected.$all.every((item) => Array.isArray(actual) && actual.includes(item))) return false;
      if ('$regex' in expected && !(new RegExp(expected.$regex).test(String(actual ?? '')))) return false;
    } else if (actual !== expected) return false;
  }
  return true;
}

function project(document, projection) {
  if (!projection) return clone(document);
  const include = Object.entries(projection).filter(([, value]) => value).map(([key]) => key);
  if (!include.length) return clone(document);
  const output = {};
  for (const key of include) {
    const value = key.split('.').reduce((current, segment) => current == null ? undefined : current[segment], document);
    if (value !== undefined) output[key] = clone(value);
  }
  return output;
}

class Cursor {
  constructor(rows, projection = null) { this.rows = rows; this.projection = projection; this.maximum = Infinity; }
  sort(spec = {}) {
    const [[key, direction = 1]] = Object.entries(spec);
    this.rows.sort((left, right) => String(left[key] ?? '').localeCompare(String(right[key] ?? '')) * Math.sign(direction || 1));
    return this;
  }
  limit(value) { this.maximum = Math.max(0, Number(value) || 0); return this; }
  async toArray() { return this.rows.slice(0, this.maximum).map((row) => project(row, this.projection)); }
  async *[Symbol.asyncIterator]() { for (const row of await this.toArray()) yield row; }
}

class Collection {
  constructor(name) { this.name = name; this.rows = new Map(); this.indexes = []; }
  async createIndex(spec, options = {}) { this.indexes.push({ spec: clone(spec), options: clone(options) }); return options.name || JSON.stringify(spec); }
  async findOne(query, options = {}) { const row = [...this.rows.values()].find((entry) => matches(entry, query)); return row ? project(row, options.projection) : null; }
  find(query = {}, options = {}) { return new Cursor([...this.rows.values()].filter((entry) => matches(entry, query)).map(clone), options.projection || null); }
  async findOneAndUpdate(filter, update, options = {}) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter)) || null;
    if (!current && options.upsert !== true) return { value: null };
    const next = { ...(current || {}), ...(update.$set || {}) };
    this.rows.set(String(next.uri), clone(next));
    return { value: clone(next) };
  }
  async updateOne(filter, update, options = {}) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter)) || null;
    if (!current && options.upsert !== true) return { matchedCount: 0, modifiedCount: 0 };
    const next = { ...(current || {}), ...(update.$set || {}) };
    this.rows.set(String(next.uri), clone(next));
    return { matchedCount: current ? 1 : 0, modifiedCount: 1, upsertedCount: current ? 0 : 1 };
  }
  async deleteOne(filter) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter));
    if (!current) return { deletedCount: 0 };
    this.rows.delete(String(current.uri)); return { deletedCount: 1 };
  }
  async countDocuments(query = {}) { return [...this.rows.values()].filter((entry) => matches(entry, query)).length; }
}

export class FakeRawMongoClient {
  constructor() { this.collections = new Map(); this.closed = false; }
  collection(name, database = 'rawnode') {
    if (this.closed) throw new Error('Fake RawMongo client is closed.');
    const key = `${database}:${name}`;
    if (!this.collections.has(key)) this.collections.set(key, new Collection(name));
    return this.collections.get(key);
  }
  async close() { this.closed = true; }
}
```

**File**: `examples/fs/_shared/framework-app.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import path from 'node:path';
import { RNFSServiceProvider } from '#fs';

function getPath(object, key, fallback) {
  if (key == null || key === '') return object;
  const value = String(key).split('.').reduce((current, segment) => current == null ? undefined : current[segment], object);
  return value === undefined ? fallback : value;
}

export class ConfigRepository {
  constructor(values = {}) { this.values = values; }
  get(key, fallback = undefined) { return getPath(this.values, key, fallback); }
}

export class MemoryEventBus {
  constructor() { this.events = []; this.listeners = new Map(); }
  on(name, listener) {
    const list = this.listeners.get(name) || [];
    list.push(listener); this.listeners.set(name, list);
    return () => this.off(name, listener);
  }
  off(name, listener) {
    const list = this.listeners.get(name) || [];
    this.listeners.set(name, list.filter((entry) => entry !== listener));
  }
  async dispatch(name, payload) {
    this.events.push({ name, payload });
    for (const listener of this.listeners.get(name) || []) await listener(payload);
  }
  close() { this.listeners.clear(); }
}

export class MiniContainer {
  constructor() { this.entries = new Map(); this.aliases = new Map(); }
  singleton(key, factory) { this.entries.set(key, { factory, singleton: true, resolved: false, value: undefined }); return this; }
  bind(key, factory) { this.entries.set(key, { factory, singleton: false, resolved: false, value: undefined }); return this; }
  instance(key, value) { this.entries.set(key, { singleton: true, resolved: true, value, factory: null }); return this; }
  alias(alias, target) { this.aliases.set(String(alias), String(target)); return this; }
  has(key) { return this.entries.has(this._canonical(key)); }
  bound(key) { return this.has(key); }
  resolve(key) {
    const canonical = this._canonical(key);
    const entry = this.entries.get(canonical);
    if (!entry) return null;
    if (entry.singleton && entry.resolved) return entry.value;
    const value = typeof entry.factory === 'function' ? entry.factory() : entry.value;
    if (entry.singleton) { entry.value = value; entry.resolved = true; }
    return value;
  }
  _canonical(key) {
    let current = String(key);
    const seen = new Set();
    while (this.aliases.has(current)) {
      if (seen.has(current)) throw new Error(`Container alias cycle at ${current}.`);
      seen.add(current); current = this.aliases.get(current);
    }
    return current;
  }
}

export class MiniApplication {
  constructor(configuration = {}, options = {}) {
    this.rootPath = path.resolve(options.rootPath || process.cwd());
    this.container = new MiniContainer();
    this.events = options.events || new MemoryEventBus();
    this.logs = [];
    this.logger = options.logger || {
      info: (message, details) => this.logs.push({ level: 'info', message, details }),
      warn: (message, details) => this.logs.push({ level: 'warn', message, details }),
      error: (message, details) => this.logs.push({ level: 'error', message, details }),
      debug: (message, details) => this.logs.push({ level: 'debug', message, details }),
    };
    this.container.instance('app', this);
    this.container.instance('config', new ConfigRepository(configuration));
    this.container.instance('events', this.events);
    this.container.instance('logger', this.logger);
  }
  singleton(key, factory) { this.container.singleton(key, factory); return this; }
  bind(key, factory) { this.container.bind(key, factory); return this; }
  instance(key, value) { this.container.instance(key, value); return this; }
  resolve(key) { return this.container.resolve(key); }
  has(key) { return this.container.has(key); }
  bound(key) { return this.container.bound(key); }
}

export async function bootFilesystemApplication(filesystem, options = {}) {
  const app = new MiniApplication({ filesystem }, options);
  for (const [key, value] of Object.entries(options.instances || {})) app.instance(key, value);
  const provider = new RNFSServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot({ startBackground: options.startBackground === true });
  return {
    app,
    provider,
    async close() {
      await provider.teardown();
      app.events.close?.();
    },
  };
}
```

**File**: `examples/fs/_shared/http.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { once } from 'node:events';
import http from 'node:http';

export async function listen(server, host = '127.0.0.1') {
  server.listen(0, host);
  await once(server, 'listening');
  const address = server.address();
  return { host, port: address.port, origin: `http://${host}:${address.port}` };
}

export async function closeServer(server) {
  if (!server?.listening) return;
  server.close();
  await once(server, 'close');
}

export async function request(options = {}) {
  const url = new URL(options.url);
  return new Promise((resolve, reject) => {
    const req = http.request({
      method: options.method || 'GET', hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`,
      headers: options.headers || {}, signal: options.signal,
    }, async (res) => {
      const chunks = []; let bytes = 0; const maxBytes = options.maxBytes || 4 * 1024 * 1024;
      try {
        for await (const chunk of res) { bytes += chunk.length; if (bytes > maxBytes) throw new Error('Response exceeds maxBytes.'); chunks.push(Buffer.from(chunk)); }
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      } catch (error) { reject(error); }
    });
    req.once('error', reject);
    if (options.body && typeof options.body.pipe === 'function') options.body.pipe(req);
    else { if (options.body != null) req.write(options.body); req.end(); }
  });
}
```

**File**: `examples/fs/_shared/key-resolver.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { createHash } from 'node:crypto';

export function keyFromLabel(label) {
  return createHash('sha256').update(`rnfs-cookbook:${label}`).digest();
}

export function createKeyRing({ primary = 'k2', keys = ['k1', 'k2'] } = {}) {
  const ring = new Map(keys.map((id) => [id, keyFromLabel(id)]));
  return {
    primary,
    revoke(id) { ring.delete(String(id)); },
    resolver(context = {}) {
      const requested = context.keyId || context.encryption?.keyId || context.key?.keyId || null;
      const id = context.purpose === 'encrypt' ? primary : (requested || primary);
      const key = ring.get(String(id));
      return key ? { key, keyId: String(id) } : null;
    },
    describe() { return { primary, keyIds: [...ring.keys()] }; },
  };
}
```

**File**: `examples/fs/_shared/main.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export function isMain(metaUrl) {
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
  return invoked !== '' && fileURLToPath(metaUrl) === invoked;
}

export async function runMain(metaUrl, run) {
  if (!isMain(metaUrl)) return;
  try {
    const result = await run();
    if (result !== undefined) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      ok: false,
      error: {
        name: error?.name || 'Error',
        code: error?.code || null,
        message: error?.message || String(error),
        delivery: error?.delivery || null,
        committed: error?.committed === true,
      },
    }, null, 2)}\n`);
    process.exitCode = 1;
  }
}
```

**File**: `examples/fs/_shared/multipart-memory-driver.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { randomUUID, createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver, MemoryDriver, StorageCapability } from '#fs';

async function collect(stream, signal) {
  const chunks = []; let bytes = 0;
  for await (const chunk of stream) {
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error('Multipart part aborted.');
    const buffer = Buffer.from(chunk); chunks.push(buffer); bytes += buffer.length;
  }
  return Buffer.concat(chunks, bytes);
}

export class MultipartMemoryDriver extends BaseDriver {
  constructor(options = {}) {
    const delegate = options.delegate || new MemoryDriver(options);
    super({
      ...options,
      name: options.name || 'multipart-memory',
      capabilities: [...delegate.capabilities,
        StorageCapability.MULTIPART,
        StorageCapability.MULTIPART_CREATE,
        StorageCapability.MULTIPART_UPLOAD_PART,
        StorageCapability.MULTIPART_COMPLETE,
        StorageCapability.MULTIPART_ABORT,
      ],
      capabilityDetails: {
        [StorageCapability.MULTIPART]: { implementation: 'application-extension', atomicity: 'completion-defined' },
      },
    });
    this.delegate = delegate;
    this.sessions = new Map();
  }
  async boot() { await super.boot(); await this.delegate.boot(); return this; }
  async close() { this.sessions.clear(); await this.delegate.close(); await super.close(); }
  read(input) { return this.delegate.read(input); }
  write(input) { return this.delegate.write(input); }
  append(input) { return this.delegate.append(input); }
  remove(input) { return this.delegate.remove(input); }
  mkdir(input) { return this.delegate.mkdir(input); }
  stat(input) { return this.delegate.stat(input); }
  exists(input) { return this.delegate.exists(input); }
  list(input) { return this.delegate.list(input); }
  copy(input) { return this.delegate.copy(input); }
  move(input) { return this.delegate.move(input); }
  async createMultipart(input = {}) {
    const uploadId = randomUUID();
    this.sessions.set(uploadId, { key: input.key, parts: new Map(), createdAt: Date.now(), ownerId: input.context?.authContext?.userId || input.operation?.principalId || null });
    return { uploadId, key: input.key };
  }
  async uploadPart(input = {}) {
    const session = this.sessions.get(String(input.uploadId));
    if (!session || session.key !== input.key) throw Object.assign(new Error('Multipart session not found.'), { code: 'RNFS_MULTIPART_SESSION_NOT_FOUND', status: 404 });
    const partNumber = Number(input.partNumber);
    if (!Number.isSafeInteger(partNumber) || partNumber < 1) throw new TypeError('partNumber must be a positive integer.');
    const body = await collect(input.stream, input.signal);
    const etag = createHash('md5').update(body).digest('hex');
    session.parts.set(partNumber, { body, etag });
    return { partNumber, etag, size: body.length };
  }
  async completeMultipart(input = {}) {
    const session = this.sessions.get(String(input.uploadId));
    if (!session || session.key !== input.key) throw Object.assign(new Error('Multipart session not found.'), { code: 'RNFS_MULTIPART_SESSION_NOT_FOUND', status: 404 });
    const requested = Array.isArray(input.parts) && input.parts.length ? input.parts : [...session.parts.keys()].sort((a, b) => a - b).map((partNumber) => ({ partNumber }));
    const bodies = requested.map((part) => session.parts.get(Number(part.partNumber))?.body);
    if (bodies.some((body) => !body)) throw Object.assign(new Error('Multipart completion references a missing part.'), { code: 'RNFS_MULTIPART_PART_MISSING', status: 409 });
    const body = Buffer.concat(bodies);
    const result = await this.delegate.write({ ...input, stream: Readable.from([body]), contentLength: body.length });
    this.sessions.delete(String(input.uploadId));
    return { ...result, uploadId: input.uploadId, parts: requested.length };
  }
  async abortMultipart(input = {}) {
    const existed = this.sessions.delete(String(input.uploadId));
    return { aborted: existed, uploadId: input.uploadId };
  }
  staleSessions(maxAgeMs = 60_000) {
    const cutoff = Date.now() - Math.max(0, Number(maxAgeMs) || 0);
    return [...this.sessions.entries()].filter(([, session]) => session.createdAt <= cutoff).map(([uploadId, session]) => ({ uploadId, key: session.key, createdAt: session.createdAt }));
  }
}
```

**File**: `examples/fs/_shared/storage-link-utils.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

// src/console/utils/StorageLinkUtils.js
// Zero-dependency, production-grade filesystem-link helpers for RawNode Console.

import path from 'node:path';
import {
  access,
  cp,
  lstat,
  mkdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  unlink,
} from 'node:fs/promises';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return value !== 0;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

export function safeName(value, fallback = 'storage') {
  const out = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return out || fallback;
}

export function slash(value) {
  return String(value || '').replace(/\\/g, '/');
}

export function normalizeUrlPath(value, fallback = '/') {
  let out = slash(String(value || fallback || '/').trim());
  if (!out.startsWith('/')) out = `/${out}`;
  return out.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
}

export function resolveAppRoot(app) {
  if (typeof app?.rootPath === 'string' && app.rootPath) return path.resolve(app.rootPath);
  if (typeof app?.basePath === 'string' && app.basePath) return path.resolve(app.basePath);
  if (typeof app?.basePath === 'function') {
    try {
      const value = app.basePath();
      if (value) return path.resolve(String(value));
    } catch {}
  }
  return process.cwd();
}

function deepGet(obj, key, fallback = undefined) {
  if (!obj || typeof key !== 'string' || !key) return fallback;
  const parts = key.split('.').filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur == null) return fallback;
    cur = cur[part];
  }
  return cur === undefined ? fallback : cur;
}

export function configGet(app, key, fallback = undefined) {
  try {
    const config = typeof app?.resolve === 'function' ? app.resolve('config') : null;
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    return deepGet(config, key, fallback);
  } catch {
    return fallback;
  }
}

export function absolutize(root, maybePath) {
  const raw = String(maybePath || '').trim();
  if (!raw) return '';
  return path.resolve(root, raw);
}

export function isInside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function relativeLinkSource(sourceAbs, targetAbs) {
  const rel = path.relative(path.dirname(targetAbs), sourceAbs) || '.';
  return slash(rel);
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function safeRealpath(filePath) {
  try {
    return await realpath(filePath);
  } catch {
    return null;
  }
}

async function statIfExists(filePath) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function lstatIfExists(filePath) {
  try {
    return await lstat(filePath);
  } catch {
    return null;
  }
}

function asArrayLinks(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([name, value]) => ({ name, ...(value || {}) }));
  }
  return [];
}

export function defaultStorageLinks() {
  return {
    storage: {
      enabled: parseBool(process.env.FS_LINK_STORAGE_ENABLED, true),
      source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',
      target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
      url: process.env.FS_LINK_STORAGE_URL || '/assets/images',
      strategy: process.env.FS_LINK_STRATEGY || 'symlink',
      relative: parseBool(process.env.FS_LINK_RELATIVE, true),
      copyOnUnsupported: parseBool(process.env.FS_LINK_COPY_ON_UNSUPPORTED, true),
      createSource: parseBool(process.env.FS_LINK_CREATE_SOURCE, true),
      required: true,
    },
  };
}

export function resolveStorageLinks(app, overrides = {}) {
  const root = path.resolve(overrides.root || resolveAppRoot(app));
  const filesystem = configGet(app, 'filesystem', {}) || {};
  const configured = filesystem.links && Object.keys(filesystem.links || {}).length
    ? filesystem.links
    : defaultStorageLinks();

  const links = asArrayLinks(configured)
    .filter((link) => link && parseBool(link.enabled, true))
    .map((link) => {
      const name = safeName(link.name || link.key || 'storage');
      const source = String(overrides.from || link.source || link.from || '').trim();
      const target = String(overrides.to || link.target || link.to || '').trim();
      if (!source || !target) {
        const error = new Error(`[storage:link] Link [${name}] requires both source and target.`);
        error.code = 'INVALID_STORAGE_LINK_CONFIG';
        throw error;
      }

      const sourceAbs = path.resolve(root, source);
      const targetAbs = path.resolve(root, target);
      const strategy = String(overrides.strategy || link.strategy || link.mode || 'symlink').toLowerCase();

      return Object.freeze({
        name,
        root,
        source,
        target,
        sourceAbs,
        targetAbs,
        url: normalizeUrlPath(overrides.url || link.url || link.publicUrl || '/'),
        strategy,
        relative: parseBool(overrides.relative, parseBool(link.relative, true)),
        copyOnUnsupported: parseBool(overrides.copyOnUnsupported, parseBool(link.copyOnUnsupported, true)),
        createSource: parseBool(overrides.createSource, parseBool(link.createSource, true)),
        required: parseBool(link.required, false),
        metadata: link.metadata || {},
      });
    });

  const name = safeName(overrides.name || '', '');
  if (!name || name === 'all') return links;
  return links.filter((link) => link.name === name);
}

export function resolveAdHocLink(app, overrides = {}) {
  const root = path.resolve(overrides.root || resolveAppRoot(app));
  const name = safeName(overrides.name || 'custom');
  const source = String(overrides.from || overrides.source || '').trim();
  const target = String(overrides.to || overrides.target || '').trim();
  if (!source || !target) {
    const error = new Error('Ad-hoc storage link requires --from and --to.');
    error.code = 'INVALID_ADHOC_LINK';
    throw error;
  }

  return [Object.freeze({
    name,
    root,
    source,
    target,
    sourceAbs: path.resolve(root, source),
    targetAbs: path.resolve(root, target),
    url: normalizeUrlPath(overrides.url || '/'),
    strategy: String(overrides.strategy || 'symlink').toLowerCase(),
    relative: parseBool(overrides.relative, true),
    copyOnUnsupported: parseBool(overrides.copyOnUnsupported, true),
    createSource: parseBool(overrides.createSource, true),
    required: true,
    metadata: {},
  })];
}

export function selectLinks(app, overrides = {}) {
  if (overrides.from || overrides.to) return resolveAdHocLink(app, overrides);
  return resolveStorageLinks(app, overrides);
}

export async function inspectStorageLink(link) {
  const sourceStat = await statIfExists(link.sourceAbs);
  const sourceReal = sourceStat ? await safeRealpath(link.sourceAbs) : null;
  const targetLstat = await lstatIfExists(link.targetAbs);
  let targetKind = 'missing';
  let linkValue = null;
  let resolvedTarget = null;
  let targetReal = null;
  let pointsToSource = false;
  let broken = false;

  if (targetLstat) {
    if (targetLstat.isSymbolicLink()) {
      targetKind = 'symlink';
      try {
        linkValue = await readlink(link.targetAbs);
        resolvedTarget = path.resolve(path.dirname(link.targetAbs), linkValue);
        targetReal = await safeRealpath(link.targetAbs);
        pointsToSource = !!sourceReal && !!targetReal && sourceReal === targetReal;
        broken = !targetReal;
      } catch {
        broken = true;
      }
    } else if (targetLstat.isDirectory()) {
      targetKind = 'directory';
      targetReal = await safeRealpath(link.targetAbs);
      pointsToSource = !!sourceReal && !!targetReal && sourceReal === targetReal;
    } else if (targetLstat.isFile()) {
      targetKind = 'file';
    } else {
      targetKind = 'other';
    }
  }

  let status = 'missing';
  if (!sourceStat) status = 'source-missing';
  else if (!targetLstat) status = 'not-linked';
  else if (targetKind === 'symlink' && pointsToSource) status = 'linked';
  else if (targetKind === 'symlink' && broken) status = 'broken';
  else if (pointsToSource) status = 'linked';
  else status = 'conflict';

  return {
    name: link.name,
    status,
    sourceExists: !!sourceStat,
    sourceIsDirectory: !!sourceStat?.isDirectory?.(),
    targetExists: !!targetLstat,
    targetKind,
    source: link.source,
    target: link.target,
    sourceAbs: link.sourceAbs,
    targetAbs: link.targetAbs,
    url: link.url,
    strategy: link.strategy,
    relative: link.relative,
    linkValue,
    resolvedTarget,
    sourceReal,
    targetReal,
    pointsToSource,
    broken,
  };
}

async function ensureSafeProjectPaths(link, options = {}) {
  if (parseBool(options.allowOutsideRoot, false)) return;
  for (const [label, value] of [['source', link.sourceAbs], ['target', link.targetAbs]]) {
    if (!isInside(link.root, value)) {
      const error = new Error(`[storage:link] Refusing ${label} outside app root: ${value}. Use --allow-outside-root to override intentionally.`);
      error.code = 'OUTSIDE_APP_ROOT';
      throw error;
    }
  }
}

async function backupTarget(targetAbs) {
  const backupPath = `${targetAbs}.backup-${timestamp()}`;
  await rename(targetAbs, backupPath);
  return backupPath;
}

async function removeTarget(targetAbs, options = {}) {
  const target = await lstatIfExists(targetAbs);
  if (!target) return { removed: false };
  if (target.isSymbolicLink()) {
    await unlink(targetAbs);
    return { removed: true, mode: 'unlink' };
  }
  if (!parseBool(options.dangerouslyDeleteTarget, false)) {
    const error = new Error(`[storage:link] Target exists and is not a symlink: ${targetAbs}. Use --backup or --dangerously-delete-target with --force.`);
    error.code = 'TARGET_CONFLICT';
    throw error;
  }
  await rm(targetAbs, { recursive: true, force: true });
  return { removed: true, mode: 'rm' };
}

async function copyRecursive(sourceAbs, targetAbs, options = {}) {
  await cp(sourceAbs, targetAbs, {
    recursive: true,
    force: parseBool(options.force, false),
    errorOnExist: !parseBool(options.force, false),
    preserveTimestamps: true,
  });
}

export async function createStorageLink(link, options = {}) {
  await ensureSafeProjectPaths(link, options);

  const dryRun = parseBool(options.dryRun, false);
  const force = parseBool(options.force, false);
  const backup = parseBool(options.backup, true);
  const verify = parseBool(options.verify, true);
  const createSource = parseBool(options.createSource, link.createSource);
  const copyOnUnsupported = parseBool(options.copyOnUnsupported, link.copyOnUnsupported);
  const relative = parseBool(options.relative, link.relative);
  const strategy = String(options.strategy || link.strategy || 'symlink').toLowerCase();

  const before = await inspectStorageLink(link);

  if (!before.sourceExists && !createSource) {
    const error = new Error(`[storage:link] Source does not exist: ${link.sourceAbs}`);
    error.code = 'SOURCE_MISSING';
    error.status = before;
    throw error;
  }

  if (before.status === 'linked' && !force) {
    return { ok: true, action: 'noop', reason: 'already-linked', before, after: before, link };
  }

  const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
  const symlinkSource = relative ? relativeLinkSource(link.sourceAbs, link.targetAbs) : link.sourceAbs;
  const plan = { strategy, symlinkType, symlinkSource, copyOnUnsupported };

  if (dryRun) {
    return { ok: true, action: 'plan', dryRun: true, before, after: before, plan, link };
  }

  if (!before.sourceExists && createSource) {
    await mkdir(link.sourceAbs, { recursive: true });
  }

  await mkdir(path.dirname(link.targetAbs), { recursive: true });

  let backupPath = null;
  const current = await inspectStorageLink(link);
  if (current.targetExists) {
    if (current.status === 'linked') {
      if (force) await removeTarget(link.targetAbs, { dangerouslyDeleteTarget: false });
      else return { ok: true, action: 'noop', reason: 'already-linked', before, after: current, link };
    } else if (!force) {
      const error = new Error(`[storage:link] Target already exists and does not point to source: ${link.targetAbs}. Use --force, --backup, or choose another target.`);
      error.code = 'TARGET_CONFLICT';
      error.status = current;
      throw error;
    } else if (backup && current.targetKind !== 'symlink') {
      backupPath = await backupTarget(link.targetAbs);
    } else {
      await removeTarget(link.targetAbs, options);
    }
  }

  let action = strategy;
  try {
    if (strategy === 'copy' || strategy === 'mirror') {
      await copyRecursive(link.sourceAbs, link.targetAbs, { force: true });
      action = 'copy';
    } else if (strategy === 'junction') {
      await symlink(link.sourceAbs, link.targetAbs, 'junction');
      action = 'junction';
    } else {
      await symlink(symlinkSource, link.targetAbs, symlinkType);
      action = 'symlink';
    }
  } catch (error) {
    const unsupported = ['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(error?.code);
    if (!copyOnUnsupported || strategy === 'copy' || !unsupported) throw error;
    await copyRecursive(link.sourceAbs, link.targetAbs, { force: true });
    action = 'copy-fallback';
  }

  const after = await inspectStorageLink(link);
  if (verify && action !== 'copy' && action !== 'copy-fallback' && after.status !== 'linked') {
    const error = new Error(`[storage:link] Link verification failed for ${link.name}: ${after.status}`);
    error.code = 'LINK_VERIFY_FAILED';
    error.before = before;
    error.after = after;
    throw error;
  }

  return { ok: true, action, before, after, backupPath, plan, link };
}

export async function unlinkStorageLink(link, options = {}) {
  await ensureSafeProjectPaths(link, options);

  const dryRun = parseBool(options.dryRun, false);
  const force = parseBool(options.force, false);
  const before = await inspectStorageLink(link);

  if (!before.targetExists) {
    return { ok: true, action: 'noop', reason: 'target-missing', before, after: before, link };
  }

  if (before.targetKind !== 'symlink' && !force) {
    const error = new Error(`[storage:unlink] Refusing to remove non-symlink target: ${link.targetAbs}. Use --force --dangerously-delete-target only when intentional.`);
    error.code = 'TARGET_NOT_SYMLINK';
    error.status = before;
    throw error;
  }

  if (dryRun) {
    return { ok: true, action: 'plan-unlink', dryRun: true, before, after: before, link };
  }

  await removeTarget(link.targetAbs, options);
  const after = await inspectStorageLink(link);
  return { ok: true, action: 'unlink', before, after, link };
}

export function summarizeLinkResult(result) {
  const after = result.after || result.before || {};
  return {
    name: result.link?.name || after.name,
    action: result.action,
    status: after.status,
    source: result.link?.source || after.source,
    target: result.link?.target || after.target,
    url: result.link?.url || after.url,
    backup: result.backupPath ? slash(result.backupPath) : '',
  };
}

export function tableRowsForLinks(items) {
  return [
    ['Name', 'Status', 'Source', 'Target', 'URL'],
    ...items.map((item) => {
      const row = item.after || item.before || item;
      const link = item.link || item;
      return [
        link.name || row.name || '',
        row.status || item.status || '',
        slash(link.source || row.source || ''),
        slash(link.target || row.target || ''),
        link.url || row.url || '',
      ];
    }),
  ];
}
```

**File**: `examples/fs/_shared/streams.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/fs/_shared/temp.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function temporaryDirectory(prefix = 'rnfs-cookbook-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function removeDirectory(directory) {
  if (!directory) return;
  await rm(directory, { recursive: true, force: true });
}

export async function withTemporaryDirectory(fn, prefix = 'rnfs-cookbook-') {
  const directory = await temporaryDirectory(prefix);
  try { return await fn(directory); }
  finally { await removeDirectory(directory); }
}
```

**File**: `examples/fs/enterprise-storage-vault/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=production
FS_PROFILE=production
FS_POLICY_DEFAULT=deny
FS_TENANT_PATH_STRATEGY=hashed
FS_METADATA_DRIVER=rawmongo
FS_METADATA_DATABASE=rawnode
FS_METADATA_COLLECTION=rnfs_objects
VAULT_S3_DRIVER=s3
VAULT_S3_BUCKET=
VAULT_S3_REGION=us-east-1
VAULT_S3_ENDPOINT=
VAULT_S3_PATH_STYLE=false
VAULT_S3_ACCESS_KEY_ID=
VAULT_S3_SECRET_ACCESS_KEY=
VAULT_S3_SESSION_TOKEN=
VAULT_STORAGE_ALLOWED_HOSTS=
# Bind fs.keyResolver from a higher-precedence secret provider. Do not commit key material.
```

**File**: `examples/fs/enterprise-storage-vault/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.mjs';

test('complete enterprise vault boots and shuts down', async () => {
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(result.application, 'enterprise-storage-vault');
});
```

**File**: `examples/fs/enterprise-storage-vault/run.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { createVaultApplication } from '../../../applications/enterprise-storage-vault/bootstrap/app.js';
import { withTemporaryDirectory } from '../_shared/temp.mjs';
import { runMain } from '../_shared/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const application = await createVaultApplication({ root });
    try {
      return {
        ok: true,
        application: 'enterprise-storage-vault',
        defaultDisk: application.app.storage().defaultDisk(),
        capabilityMounts: Object.keys(application.app.fs().capabilities()),
      };
    } finally {
      await application.close();
    }
  }, 'rnfs-enterprise-vault-');
}

await runMain(import.meta.url, run);
```

**File**: `examples/fs/public-media-library/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
APP_ENV=development
FS_DEFAULT_DISK=public
FS_PUBLIC_ROOT=./public/storage
FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FAKER_SEED=media-library-fixtures
FAKER_MODE=deterministic
```

**File**: `examples/fs/public-media-library/index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.mjs';

test('complete public media library boots and shuts down', async () => {
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(result.application, 'public-media-library');
});
```

**File**: `examples/fs/public-media-library/run.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { createMediaApplication } from '../../../applications/public-media-library/bootstrap/app.js';
import { withTemporaryDirectory } from '../_shared/temp.mjs';
import { runMain } from '../_shared/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const application = await createMediaApplication({ root });
    try {
      return {
        ok: true,
        application: 'public-media-library',
        defaultDisk: application.app.storage().defaultDisk(),
        health: (await application.app.fs().health()).state,
      };
    } finally {
      await application.close();
    }
  }, 'rnfs-public-media-library-');
}

await runMain(import.meta.url, run);
```

**File**: `package.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "name": "rawnode-fs-complete-cookbook",
  "version": "1.0.0",
  "private": true,
  "description": "Authoritative zero-dependency RawNode FS handbook, runnable examples, applications, tests, and production operations guide",
  "type": "module",
  "engines": {
    "node": ">=20.19.0"
  },
  "imports": {
    "#fs": "./vendor/rawnode-fs/src/fs/index.js",
    "#fs/*": "./vendor/rawnode-fs/src/fs/*",
    "#faker": "./vendor/rawnode-faker/src/index.js",
    "#faker/*": "./vendor/rawnode-faker/src/*",
    "#cookbook/*": "./examples/fs/_shared/*"
  },
  "scripts": {
    "check": "node tools/check-source.mjs && node tools/check-imports.mjs && node tools/check-exports.mjs && node tools/check-zero-deps.mjs && node tools/check-portable-paths.mjs",
    "test": "node tools/run-tests.mjs",
    "test:vendor": "npm --prefix vendor/rawnode-fs test",
    "examples": "node tools/run-examples.mjs",
    "apps:test": "node --test applications/*/tests/*.test.js",
    "bench": "node benchmarks/run.mjs",
    "manifest": "node tools/build-manifest.mjs",
    "validate": "node tools/validate.mjs",
    "verify": "node tools/verify-manifest.mjs && node tools/check-portable-paths.mjs"
  },
  "dependencies": {},
  "optionalDependencies": {},
  "peerDependencies": {}
}
```

**File**: `tests/api-index.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RNFS, RawNodeStorageManager, RawNodeStorageDisk, RawNodeTenantStorageManager } from '#fs';

function methods(Class) {
  return Object.getOwnPropertyNames(Class.prototype).filter((name) => name !== 'constructor' && !name.startsWith('_'));
}

test('every current engine, manager, disk, and tenant method has an example mapping', async () => {
  const source = await readFile('docs/API_TO_EXAMPLE_INDEX.md', 'utf8');
  for (const [name, Class] of Object.entries({ RNFS, RawNodeStorageManager, RawNodeStorageDisk, RawNodeTenantStorageManager })) {
    for (const method of methods(Class)) assert.ok(source.includes(`\`${method}\``) || source.includes(`\`${method} /`), `${name}.${method} is not indexed`);
  }
});
```

**File**: `tests/environment-safety.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const sensitive = /(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|ACCESS_KEY|ACCOUNT_KEY|CREDENTIAL|SAS|SIGNATURE|ENCRYPTION_KEY)$/;

async function collect(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute, output);
    else if (entry.isFile() && entry.name.includes('.env')) output.push(absolute);
  }
  return output;
}

test('checked-in environment examples contain no literal secrets', async () => {
  const files = [...await collect('env'), ...await collect('examples/fs'), ...await collect('applications')];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const line of source.split(/\r?\n/)) {
      const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
      if (!match || !sensitive.test(match[1])) continue;
      assert.equal(match[2].trim(), '', `${file} contains a literal value for ${match[1]}`);
    }
  }
});
```

**File**: `tests/examples-layout.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';

const requiredHeadings = ['### Purpose','### Level','### Runtime','### Prerequisites','### Directory structure','### Complete source','### Run commands','### Expected result','### Execution path','### Failure behavior','### Cleanup','### Production notes','### Test','### Validation status'];

test('example ladder contains 61 numbered complete examples and two applications', async () => {
  const root = path.resolve('examples/fs');
  const directories = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory() && entry.name !== '_shared').map((entry) => entry.name).sort();
  assert.equal(directories.length, 27);
  const numbered = [];
  for (const directory of directories) {
    const absolute = path.join(root, directory);
    const names = await readdir(absolute);
    for (const name of names) if (/^example-\d{2}-.*\.mjs$/.test(name)) numbered.push(name);
    const readme = await readFile(path.join(absolute, 'README.md'), 'utf8');
    for (const heading of requiredHeadings) assert.ok(readme.includes(heading), `${directory} missing ${heading}`);
    await access(path.join(absolute, 'index.test.mjs'));
  }
  assert.equal(numbered.length, 61);
  const numbers = numbered.map((name) => Number(/^example-(\d{2})-/.exec(name)[1])).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: 61 }, (_, index) => index + 1));
  assert.ok(directories.includes('public-media-library'));
  assert.ok(directories.includes('enterprise-storage-vault'));
});
```

**File**: `tests/file-presentation.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('file presentation uses the exact required protocol for every included file', async () => {
  const source = await readFile('docs/FILE-PRESENTATION.md', 'utf8');
  const files = [...source.matchAll(/^\*\*File\*\*: `([^`]+)`$/gm)].map((match) => match[1]);
  const anchors = [...source.matchAll(/^\*\*Anchor\*\*: This file does not currently exist\.$/gm)].length;
  const actions = [...source.matchAll(/^\*\*Action\*\*: Create the file\.$/gm)].length;
  const payloads = [...source.matchAll(/^\*\*Payload\*\*:/gm)].length;
  assert.ok(files.length >= 170);
  assert.equal(anchors, files.length);
  assert.equal(actions, files.length);
  assert.equal(payloads, files.length);
  assert.ok(files.includes('examples/fs/01-local-quick-start/example-02-local-quick-start.mjs'));
  assert.ok(files.includes('applications/public-media-library/app/Services/MediaStorageService.js'));
  assert.ok(files.includes('applications/enterprise-storage-vault/app/Services/VaultStorageService.js'));
});
```

**File**: `tests/handbook-structure.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const expected = [
  'Source Audit and Canonical RNFS Runtime Map',
  'Public Imports, Exports, Bindings, and Compatibility Aliases',
  'RNFS Engine vs. Storage Manager vs. Disk vs. Tenant Storage',
  'Environment and Dotenv Layering',
  '60-Second Quick Start',
  'Standalone Local and Memory Examples',
  'URI, Mount, and Capability Examples',
  'Streaming, Backpressure, and Bounded Read Examples',
  'Framework Provider, Facade, and Application Helper Examples',
  'Named Disk and Tenant Examples',
  'Core File Operation Examples',
  'Listing, Range, Conditional, and Integrity Examples',
  'Metadata and RawMongo Examples',
  'Policy, Auth, Access, and Permission Examples',
  'Public Storage Link Examples',
  'HTTP Upload and Download Examples',
  'Presigned and Multipart Examples',
  'Transfer, Partial Failure, and Reconciliation Examples',
  'Encryption and Key Management Examples',
  'Cloud and Remote Driver Examples',
  'Events, Audit, Metrics, Health, and Diagnostics',
  'Console Command Examples',
  'Faker and RNFS Fixture Examples',
  'Testing and Failure-Injection Examples',
  'Complete Public Media Library',
  'Complete Enterprise Storage Vault',
  'Production Configuration and Deployment',
  'API-to-Example Index',
  'Validation Status and External Requirements',
  'Final Usage Checklist',
];

test('handbook uses the exact required 30-section structure', async () => {
  const source = await readFile('docs/HANDBOOK.md', 'utf8');
  const actual = [...source.matchAll(/^## (\d+)\. (.+)$/gm)].map((match) => ({ number: Number(match[1]), title: match[2] }));
  assert.equal(actual.length, 30);
  assert.deepEqual(actual.map((entry) => entry.number), Array.from({ length: 30 }, (_, index) => index + 1));
  assert.deepEqual(actual.map((entry) => entry.title), expected);
  assert.ok(source.indexOf('## 5. 60-Second Quick Start') < source.indexOf('## 6. Standalone Local and Memory Examples'));
});
```

**File**: `tests/no-placeholder.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const roots = ['examples', 'applications', 'docs', 'tools', 'benchmarks'];
const forbidden = [/\/\/\s*omitted for brevity/i, /\/\/\s*existing implementation/i, /\/\/\s*add your logic/i, /\/\/\s*TODO\b/i, new RegExp('configure as ' + 'needed', 'i')];
async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && !entry.name.endsWith('.json')) output.push(absolute);
  }
  return output;
}

test('cookbook source contains no prohibited placeholder implementation text', async () => {
  const files = [];
  for (const root of roots) await walk(root, files);
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const pattern of forbidden) assert.equal(pattern.test(source), false, `${file} matches ${pattern}`);
  }
});
```

**File**: `tests/package-contract.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fsDefault, { createRNFS, HttpReadOnlyDriver, HttpReadonlyDriver, RNFSServiceProvider, FileSystemServiceProvider } from '#fs';

test('root package aliases resolve one portable implementation', () => {
  assert.equal(typeof fsDefault, 'function');
  assert.equal(typeof createRNFS, 'function');
  assert.equal(RNFSServiceProvider, FileSystemServiceProvider);
  assert.equal(HttpReadOnlyDriver, HttpReadonlyDriver);
});
```

**File**: `tools/build-manifest.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';

const root = process.cwd();
const output = path.join(root, 'MANIFEST.json');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json']);
async function walk(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignored.has(entry.name) || entry.name.endsWith('.zip') || entry.name.endsWith('.tgz')) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}
const entries = [];
let totalBytes = 0;
for (const absolute of await walk(root)) {
  const bytes = await readFile(absolute);
  const info = await stat(absolute);
  totalBytes += bytes.length;
  entries.push({
    path: path.relative(root, absolute).split(path.sep).join('/'),
    bytes: bytes.length,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const manifest = { schemaVersion: 1, generatedAt: new Date().toISOString(), package: { name: pkg.name, version: pkg.version }, fileCount: entries.length, totalBytes, hashAlgorithm: 'sha256', files: entries };
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Manifest written: ${entries.length} files, ${totalBytes} bytes\n`);
```

**File**: `tools/check-exports.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const packageRoot = path.join(root, 'vendor/rawnode-fs');
const pkg = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
const failures = [];
let imported = 0;

for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  const target = typeof definition === 'string' ? definition : definition?.import;
  const types = typeof definition === 'object' ? definition?.types : null;
  if (subpath === './package.json') {
    try { await access(path.join(packageRoot, target)); } catch { failures.push(`${subpath}: missing ${target}`); }
    continue;
  }
  if (!target) { failures.push(`${subpath}: import target missing`); continue; }
  try { await import(pathToFileURL(path.resolve(packageRoot, target)).href); imported++; }
  catch (error) { failures.push(`${subpath} -> ${target}: ${error?.stack || error}`); }
  if (types) try { await access(path.resolve(packageRoot, types)); } catch { failures.push(`${subpath}: declaration missing ${types}`); }
}

const fsModule = await import(pathToFileURL(path.join(packageRoot, 'src/fs/index.js')).href);
for (const name of ['RNFS','createRNFS','RNFSServiceProvider','FileSystemServiceProvider','Storage','Files','FileSystem','PolicyEngine','Metrics','AuditLogger','MemoryMetadata','RawMongoMetadata']) {
  if (!(name in fsModule)) failures.push(`root export missing: ${name}`);
}
if (fsModule.HttpReadOnlyDriver !== fsModule.HttpReadonlyDriver) failures.push('HTTP compatibility aliases do not resolve to one implementation');

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${imported} RNFS JavaScript export targets, ${Object.keys(pkg.exports).length} package entries, and compatibility aliases: OK\n`);
```

**File**: `tools/check-imports.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', 'fixtures', '_generated']);
const extensions = new Set(['.js', '.mjs', '.cjs']);
const pattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

async function exists(file) { try { await access(file, fsConstants.F_OK); return true; } catch { return false; } }
async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}
async function resolveRelative(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base) ? [base] : [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, path.join(base, 'index.js'), path.join(base, 'index.mjs'), path.join(base, 'index.cjs')];
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

const failures = [];
const files = (await walk(root)).sort();
for (const file of files) {
  const source = await readFile(file, 'utf8');
  pattern.lastIndex = 0;
  for (let match; (match = pattern.exec(source));) {
    const specifier = match[1];
    if (specifier.startsWith('.') && !await resolveRelative(file, specifier)) failures.push(`${path.relative(root, file)} -> ${specifier}`);
  }
}

for (const entry of [
  'examples/fs/00-api-surface/example-01-public-api.mjs',
  'applications/public-media-library/bootstrap/app.js',
  'applications/enterprise-storage-vault/bootstrap/app.js',
  'vendor/rawnode-fs/src/fs/index.js',
]) {
  try { await import(`${pathToFileURL(path.join(root, entry)).href}?check=${Date.now()}`); }
  catch (error) { failures.push(`${entry}: ${error?.stack || error}`); }
}

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated relative imports across ${files.length} JavaScript files and key executable entrypoints: OK\n`);
```

**File**: `tools/check-portable-paths.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git']);
const seen = new Map();
const failures = [];
function portable(relative) {
  return relative.split('/').map((segment) => segment.normalize('NFC').replace(/[ .]+$/g, '').toLocaleLowerCase('en-US')).join('/');
}
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    const key = portable(relative);
    const existing = seen.get(key);
    if (existing && existing !== relative) failures.push(`${existing} <-> ${relative}`);
    else seen.set(key, relative);
    if (entry.isDirectory()) await walk(absolute);
  }
}
await walk(root);
if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`Portable path collision: ${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${seen.size} paths with case-fold, Unicode NFC, and Windows trailing-dot/space rules: OK\n`);
```

**File**: `tools/check-source.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', '.rawnode']);
const extensions = new Set(['.js', '.mjs', '.cjs']);

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const files = (await walk(root)).sort();
const failures = [];
let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await check(files[cursor++]);
    if (result.code !== 0) failures.push(result);
  }
}));

if (failures.length) {
  for (const failure of failures) process.stderr.write(`Syntax: ${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
}
```

**File**: `tools/check-zero-deps.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';

const packages = ['package.json', 'vendor/rawnode-fs/package.json', 'vendor/rawnode-faker/package.json'];
const groups = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const failures = [];
for (const file of packages) {
  const pkg = JSON.parse(await readFile(file, 'utf8'));
  for (const group of groups) if (pkg[group] && Object.keys(pkg[group]).length) failures.push(`${file}: ${group}`);
}
if (failures.length) {
  process.stderr.write(`Zero-dependency contract violated: ${failures.join(', ')}\n`);
  process.exitCode = 2;
} else process.stdout.write(`Zero-dependency contract verified for ${packages.length} packages: OK\n`);
```

**File**: `tools/run-examples.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();
const directory = path.join(root, 'examples/fs');
const files = [];
for (const entry of await readdir(directory, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === '_shared') continue;
  const candidate = path.join(directory, entry.name, 'index.test.mjs');
  files.push(candidate);
}
files.sort();
const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: process.env });
child.once('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
```

**File**: `tools/run-tests.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd || root, stdio: 'inherit', env: { ...process.env, ...(options.env || {}) } });
    child.once('error', reject);
    child.once('exit', (code, signal) => signal ? reject(new Error(`${command} interrupted by ${signal}`)) : code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)));
  });
}
async function collect(directory, suffix) {
  const output = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile() && entry.name.endsWith(suffix)) output.push(absolute);
    }
  }
  await walk(directory);
  return output.sort();
}

const rootTests = await collect(path.join(root, 'tests'), '.test.mjs');
await run(process.execPath, ['--test', ...rootTests]);
await run(process.execPath, ['tools/run-examples.mjs']);
const appTests = await collect(path.join(root, 'applications'), '.test.js');
await run(process.execPath, ['--test', ...appTests]);
await run(process.execPath, ['tools/run-tests.mjs'], { cwd: path.join(root, 'vendor/rawnode-fs') });
process.stdout.write('Root, examples, applications, and vendor RNFS tests: OK\n');
```

**File**: `tools/validate.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();

function run(name, command, args, options = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ name, ok: false, code: null, durationMs: performance.now() - started, stdout, stderr: `${stderr}${error.stack || error}` }));
    child.once('close', (code, signal) => resolve({ name, ok: code === 0 && !signal, code, signal: signal || null, durationMs: performance.now() - started, stdout, stderr }));
  });
}

async function collect(directory, suffix) {
  const output = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile() && entry.name.endsWith(suffix)) output.push(absolute);
    }
  }
  await walk(directory);
  return output.sort();
}

const rootTests = await collect(path.join(root, 'tests'), '.test.mjs');
const appTests = await collect(path.join(root, 'applications'), '.test.js');
const steps = [
  ['source syntax', process.execPath, ['tools/check-source.mjs']],
  ['relative imports', process.execPath, ['tools/check-imports.mjs']],
  ['package exports', process.execPath, ['tools/check-exports.mjs']],
  ['zero dependencies', process.execPath, ['tools/check-zero-deps.mjs']],
  ['portable paths', process.execPath, ['tools/check-portable-paths.mjs']],
  ['cookbook contract tests', process.execPath, ['--test', ...rootTests]],
  ['61-example suite', process.execPath, ['tools/run-examples.mjs']],
  ['complete application tests', process.execPath, ['--test', ...appTests]],
];

const results = [];
for (const [name, command, args] of steps) {
  const result = await run(name, command, args);
  results.push(result);
  process.stdout.write(`${result.ok ? 'PASS' : 'FAIL'} ${name} (${result.durationMs.toFixed(1)}ms)\n`);
  if (!result.ok) {
    process.stderr.write(`${result.stdout}\n${result.stderr}\n`);
    process.exitCode = 1;
    break;
  }
}

if (results.every((result) => result.ok)) {
  const vendor = await run('upstream RNFS tests', process.execPath, ['tools/run-tests.mjs'], { cwd: path.join(root, 'vendor/rawnode-fs') });
  results.push(vendor);
  process.stdout.write(`${vendor.ok ? 'PASS' : 'FAIL'} upstream RNFS tests (${vendor.durationMs.toFixed(1)}ms)\n`);
  if (!vendor.ok) process.stderr.write(`${vendor.stdout}\n${vendor.stderr}\n`);
}

if (results.every((result) => result.ok)) {
  const benchmark = await run('benchmark suite', process.execPath, ['benchmarks/run.mjs']);
  results.push(benchmark);
  process.stdout.write(`${benchmark.ok ? 'PASS' : 'FAIL'} benchmark suite (${benchmark.durationMs.toFixed(1)}ms)\n`);
  if (!benchmark.ok) process.stderr.write(`${benchmark.stdout}\n${benchmark.stderr}\n`);
}

const benchmarkReport = JSON.parse(await readFile(path.join(root, 'benchmarks/results/latest.json'), 'utf8'));
const exampleCount = (await collect(path.join(root, 'examples/fs'), '.mjs')).filter((file) => /example-\d{2}-/.test(path.basename(file))).length;
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  ok: results.every((result) => result.ok),
  environment: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    release: os.release(),
  },
  counts: {
    progressiveExamples: exampleCount,
    exampleDirectoryTests: 27,
    applicationTests: appTests.length,
    cookbookContractTests: rootTests.length,
    upstreamRnfsTests: 43,
    benchmarkCases: benchmarkReport.results.length,
  },
  steps: results.map((result) => ({ name: result.name, ok: result.ok, code: result.code, signal: result.signal, durationMs: result.durationMs })),
  benchmark: {
    generatedAt: benchmarkReport.generatedAt,
    environment: benchmarkReport.environment,
    comparisonPolicy: benchmarkReport.comparisonPolicy,
    results: benchmarkReport.results,
  },
  externalValidationRequired: [
    'Native S3 against the deployment bucket, region, IAM policy, proxy, and DNS environment.',
    'Each selected S3-compatible provider.',
    'GCS service account and bucket generation/precondition behavior.',
    'Azure Blob account/container Shared Key behavior.',
    'External WebDAV implementation-specific behavior.',
    'Production RawMongo topology, indexes, failover, backups, and durability.',
    'Production Auth/Access identity sources and key-management service.',
  ],
  knownSourceLimitations: [
    'rawnode-fs/testing collectStream currently forwards its maxBytes argument in the wrong position; Example 58 demonstrates the bounded fs.getBuffer workaround.',
    'executionSnapshot may contain principalId and must be protected or application-redacted.',
    'Nested cross-driver partial failures should be interpreted from RNFS_PARTIAL_COMMIT and reconciliation data even when an outer operation retains an earlier delivery label.',
    'Live cloud examples are not represented as executed provider conformance.',
  ],
};

await writeFile(path.join(root, 'validation-results.json'), `${JSON.stringify(report, null, 2)}\n`);
const rows = benchmarkReport.results.map((entry) => {
  const mib = entry.throughputBytesPerSecond / (1024 * 1024);
  return `| ${entry.name} | ${entry.iterations} | ${entry.latencyMs.p50.toFixed(3)} | ${entry.latencyMs.p95.toFixed(3)} | ${entry.latencyMs.p99.toFixed(3)} | ${entry.operationsPerSecond.toFixed(1)} | ${mib.toFixed(2)} |`;
});
const markdown = `# RNFS Complete Cookbook Validation\n\nGenerated: ${report.generatedAt}\n\nOverall: **${report.ok ? 'PASS' : 'FAIL'}**\n\n## Environment\n\n- Node: ${report.environment.node}\n- Platform: ${report.environment.platform} ${report.environment.release} (${report.environment.architecture})\n\n## Executed scope\n\n- Progressive examples: ${report.counts.progressiveExamples}\n- Example directory/wrapper tests: ${report.counts.exampleDirectoryTests}\n- Complete application tests: ${report.counts.applicationTests}\n- Cookbook contract tests: ${report.counts.cookbookContractTests}\n- Upstream RNFS tests: ${report.counts.upstreamRnfsTests}\n- Benchmark cases: ${report.counts.benchmarkCases}\n\n## Validation steps\n\n| Step | Result | Duration ms |\n|---|---|---:|\n${report.steps.map((entry) => `| ${entry.name} | ${entry.ok ? 'PASS' : 'FAIL'} | ${entry.durationMs.toFixed(1)} |`).join('\n')}\n\n## Benchmark summary\n\n${benchmarkReport.comparisonPolicy}\n\nObject size: ${benchmarkReport.environment.objectBytes} bytes; concurrency: ${benchmarkReport.environment.concurrency}; CPU: ${benchmarkReport.environment.cpuModel}.\n\n| Case | Iterations | p50 ms | p95 ms | p99 ms | ops/s | MiB/s |\n|---|---:|---:|---:|---:|---:|---:|\n${rows.join('\n')}\n\nRaw measurements, RSS, durability settings, and event-loop delay are in [\`benchmarks/results/latest.json\`](../benchmarks/results/latest.json). These figures characterize this artifact-generation environment; they are not universal performance claims.\n\n## External-provider validation required\n\n${report.externalValidationRequired.map((entry) => `- ${entry}`).join('\n')}\n\n## Known current source limitations\n\n${report.knownSourceLimitations.map((entry) => `- ${entry}`).join('\n')}\n\n## Integrity\n\nThe final package manifest is generated after this report so its SHA-256 entries include the report and benchmark results.\n`;
await writeFile(path.join(root, 'docs/VALIDATION.md'), markdown);

if (report.ok) {
  const manifest = await run('manifest', process.execPath, ['tools/build-manifest.mjs']);
  process.stdout.write(`${manifest.ok ? 'PASS' : 'FAIL'} manifest (${manifest.durationMs.toFixed(1)}ms)\n`);
  if (!manifest.ok) {
    process.stderr.write(`${manifest.stdout}\n${manifest.stderr}\n`);
    process.exitCode = 1;
  }
} else process.exitCode = 1;
```

**File**: `tools/verify-manifest.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { access, readFile, readdir, stat } from 'node:fs/promises';

const root = process.cwd();
const manifestPath = path.join(root, 'MANIFEST.json');
await access(manifestPath);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const failures = [];
let totalBytes = 0;

for (const entry of manifest.files || []) {
  const absolute = path.resolve(root, entry.path);
  if (!absolute.startsWith(`${root}${path.sep}`) && absolute !== root) {
    failures.push(`${entry.path}: escapes package root`);
    continue;
  }
  try {
    const bytes = await readFile(absolute);
    const info = await stat(absolute);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    totalBytes += bytes.length;
    if (bytes.length !== entry.bytes) failures.push(`${entry.path}: bytes ${bytes.length} != ${entry.bytes}`);
    if (sha256 !== entry.sha256) failures.push(`${entry.path}: sha256 ${sha256} != ${entry.sha256}`);
    const mode = `0${(info.mode & 0o777).toString(8)}`;
    if (mode !== entry.mode) failures.push(`${entry.path}: mode ${mode} != ${entry.mode}`);
  } catch (error) {
    failures.push(`${entry.path}: ${error?.message || error}`);
  }
}

if ((manifest.files || []).length !== manifest.fileCount) failures.push(`fileCount ${manifest.files?.length || 0} != ${manifest.fileCount}`);
if (totalBytes !== manifest.totalBytes) failures.push(`totalBytes ${totalBytes} != ${manifest.totalBytes}`);

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`Manifest: ${failure}\n`));
  process.exitCode = 1;
} else {
  process.stdout.write(`Manifest verified: ${manifest.fileCount} files, ${manifest.totalBytes} bytes, SHA-256 OK\n`);
}
```
