

const {BSONValue} = require('./bson-value')

class MinKey extends BSONValue {
  get _bsontype() {
    return 'MinKey';
  }
  toExtendedJSON() {
    return { $minKey: 1 };
  }

  static fromExtendedJSON() {
    return new MinKey();
  }
  inspect() {
    return 'new MinKey()';
  }
}

module.exports = {MinKey};
