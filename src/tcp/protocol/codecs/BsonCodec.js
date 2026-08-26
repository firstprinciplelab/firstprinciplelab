'use strict';
export class BsonCodec {
  constructor(bson) {
    if (!bson || typeof bson.serialize !== 'function' || typeof bson.deserialize !== 'function') {
      throw new TypeError('BsonCodec requires an injected BSON implementation');
    }
    this.name = 'bson'; this.bson = bson;
  }
  encode(value) { return this.bson.serialize(value); }
  decode(buffer) { return this.bson.deserialize(Buffer.from(buffer)); }
}
export default BsonCodec;
