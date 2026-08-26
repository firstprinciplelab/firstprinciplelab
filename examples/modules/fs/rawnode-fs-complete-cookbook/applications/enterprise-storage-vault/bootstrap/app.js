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
