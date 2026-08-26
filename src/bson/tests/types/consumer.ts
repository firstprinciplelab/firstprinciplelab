import BSON, {
  ObjectId,
  createBSON,
  serialize,
  deserialize,
  type Document,
  type SerializeOptions,
} from 'raw-bson';
import { RawMongoBsonCodec, crc32c } from 'raw-bson/rawmongo';
import { BsonFixtureFactory } from 'raw-bson/testing';
import { ByteArena } from 'raw-bson/memory';

const input: Document = { _id: new ObjectId(), name: 'RawNode', count: 1 };
const options: SerializeOptions = { ignoreUndefined: true };
const bytes = serialize(input, options);
const output = deserialize<{ name: string; count: number }>(bytes);
output.name.toUpperCase();

const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const leased = runtime.serializeLeased({ ok: true });
leased.release();
runtime.encoder().checkKeys().encode({ ok: true });
runtime.decoder().bigInt64().decode(bytes);
const view = runtime.view<{ name: string }>(bytes);
view.get('name')?.toUpperCase();
view.release();

const codec = new RawMongoBsonCodec(runtime);
const message = codec.encodeOpMsg({ ping: 1, $db: 'admin' });
message.release();
crc32c(bytes);
new BsonFixtureFactory(1).document();
new ByteArena().snapshot();
void BSON.EJSON.stringify(input);


const rootLease = BSON.serializeLeased({ value: 1 });
rootLease.buffer.byteLength;
rootLease.toOwnedBuffer();
rootLease.release();
const encodedAlias: Uint8Array = BSON.encode({ value: 1 });
const decodedAlias = BSON.decode<{ value: number }>(encodedAlias);
const sizeAlias: number = BSON.sizeOf(decodedAlias);
const arrayDocument = BSON.view<{ values: unknown[] }>(BSON.serialize({ values: [1, 2] }));
const arrayView = arrayDocument.getView('values');
if (arrayView instanceof BSON.BsonArrayView) {
  const first: unknown = arrayView.at(0);
  void first;
}
void sizeAlias;
