

const {BSONValue } = require('./bson-value')

class MaxKey extends BSONValue {
  get _bsontype() {
    return 'MaxKey';
  }

  toExtendedJSON() {
    return { $maxKey: 1 };
  }

  static fromExtendedJSON() {
    return new MaxKey();
  }

  inspect() {
    return 'new MaxKey()';
  }
}
module.exports = {MaxKey};
