'use strict';

// Foundation compatibility entrypoint. The implementation lives in the RNFS
// module so standalone and framework imports cannot drift again.
export {
  RNFSServiceProvider,
  RNFSServiceProvider as default,
  RawNodeStorageManager,
  RawNodeStorageDisk,
  RawNodeTenantStorageManager,
} from '#fs';
