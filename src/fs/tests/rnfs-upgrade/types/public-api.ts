import createRNFS, { RNFS, Storage, StorageCapability, type OperationOptions } from 'rawnode-fs';
import { LocalDriver } from 'rawnode-fs/drivers';
import { createTestRNFS, collectStream } from 'rawnode-fs/testing';

const options: OperationOptions = { timeoutMs: 1000, range: { start: 0, end: 3 } };
const fs: RNFS = createRNFS({ mounts: { memory: { driver: 'memory' } } });
const testFs: RNFS = createTestRNFS();
void fs.read('memory://memory/a', options).then((stream) => collectStream(stream, { maxBytes: 1024 }));
void fs.write('memory://memory/a', new Uint8Array([1, 2, 3]));
void fs.getText('memory://memory/a', { maxBytes: 1024 });
void Storage.disk('memory').put('a', 'value');
const local = new LocalDriver({ root: '/tmp/rnfs-types' });
local.supports(StorageCapability.READ);
void testFs.close();
