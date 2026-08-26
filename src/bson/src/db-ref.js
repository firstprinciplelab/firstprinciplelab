const { BSONValue }  = require( './bson-value');
const { defaultInspect }  = require( './parser/utils');

/**
 * Checks if a value is DBRef-like.
 * @internal
 */
function isDBRefLike(value) {
  return (
    value != null &&
    typeof value === 'object' &&
    '$id' in value &&
    value.$id != null &&
    '$ref' in value &&
    typeof value.$ref === 'string' &&
    // If '$db' is defined it MUST be a string, otherwise it should be absent
    (!('$db' in value) || (('$db' in value) && typeof value.$db === 'string'))
  );
}

/**
 * A class representation of the BSON DBRef type.
 * @public
 * @category BSONType
 */
class DBRef extends BSONValue {
  get _bsontype() {
    return 'DBRef';
  }

  // Properties: collection, oid, db, fields
  constructor(collection, oid, db, fields) {
    super();
    // Check if namespace has been provided in "collection"
    const parts = collection.split('.');
    if (parts.length === 2) {
      db = parts.shift();
      collection = parts.shift();
    }
    this.collection = collection;
    this.oid = oid;
    this.db = db;
    this.fields = fields || {};
  }

  // For compatibility with older parsers using "namespace"
  get namespace() {
    return this.collection;
  }
  set namespace(value) {
    this.collection = value;
  }

  toJSON() {
    const o = Object.assign(
      {
        $ref: this.collection,
        $id: this.oid
      },
      this.fields
    );
    if (this.db != null) o.$db = this.db;
    return o;
  }

  toExtendedJSON(options) {
    options = options || {};
    let o = {
      $ref: this.collection,
      $id: this.oid
    };
    if (options.legacy) {
      return o;
    }
    if (this.db) o.$db = this.db;
    o = Object.assign(o, this.fields);
    return o;
  }

  static fromExtendedJSON(doc) {
    const copy = Object.assign({}, doc);
    delete copy.$ref;
    delete copy.$id;
    delete copy.$db;
    return new DBRef(doc.$ref, doc.$id, doc.$db, copy);
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    const args = [
      inspectFn(this.namespace, options),
      inspectFn(this.oid, options),
      ...(this.db ? [inspectFn(this.db, options)] : []),
      ...(Object.keys(this.fields).length > 0 ? [inspectFn(this.fields, options)] : [])
    ];
    // If using default inspect, wrap the oid output in new ObjectId(...)
    args[1] = inspectFn === defaultInspect ? `new ObjectId(${args[1]})` : args[1];
    return `new DBRef(${args.join(', ')})`;
  }
}

module.exports = {
  DBRef,
  isDBRefLike
}
