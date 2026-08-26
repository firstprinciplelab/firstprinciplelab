const { BSONValue }  = require( './bson-value');
const { defaultInspect }  = require( './parser/utils');

/**
 * A class representation of the BSON Code type.
 * @public
 * @category BSONType
 */
class Code extends BSONValue {
  get _bsontype() {
    return 'Code';
  }

  /**
   * @param code - a string or function.
   * @param scope - an optional scope for the function.
   */
  constructor(code, scope) {
    super();
    this.code = code.toString();
    this.scope = scope != null ? scope : null;
  }

  toJSON() {
    if (this.scope != null) {
      return { code: this.code, scope: this.scope };
    }
    return { code: this.code };
  }

  toExtendedJSON() {
    if (this.scope) {
      return { $code: this.code, $scope: this.scope };
    }
    return { $code: this.code };
  }

  static fromExtendedJSON(doc) {
    return new Code(doc.$code, doc.$scope);
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    let parametersString = inspectFn(this.code, options);
    const multiLineFn = parametersString.includes('\n');
    if (this.scope != null) {
      parametersString += `,${multiLineFn ? '\n' : ' '}${inspectFn(this.scope, options)}`;
    }
    const endingNewline = multiLineFn && this.scope === null;
    return `new Code(${multiLineFn ? '\n' : ''}${parametersString}${endingNewline ? '\n' : ''})`;
  }
}

module.exports = { Code };
