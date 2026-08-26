const { BSONValue } = require('./bson-value');
const { BSONError } = require('./error');
const { defaultInspect, getStylizeFunction } = require('./parser/utils');

function alphabetize(str) {
  return str.split('').sort().join('');
}

class BSONRegExp extends BSONValue {
  get _bsontype() {
    return 'BSONRegExp';
  }

  /**
   * Constructs a BSONRegExp instance.
   * @param {string} pattern - The regular expression pattern to match.
   * @param {string} [options] - The regular expression options.
   */
  constructor(pattern, options) {
    super();
    this.pattern = pattern;
    this.options = alphabetize(options || '');

    if (this.pattern.indexOf('\x00') !== -1) {
      throw new BSONError(
        `BSON Regex patterns cannot contain null bytes, found: ${JSON.stringify(this.pattern)}`
      );
    }
    if (this.options.indexOf('\x00') !== -1) {
      throw new BSONError(
        `BSON Regex options cannot contain null bytes, found: ${JSON.stringify(this.options)}`
      );
    }

    // Validate options: only allowed flags are i, m, x, l, s, u.
    for (let i = 0; i < this.options.length; i++) {
      const flag = this.options[i];
      if (
        flag !== 'i' &&
        flag !== 'm' &&
        flag !== 'x' &&
        flag !== 'l' &&
        flag !== 's' &&
        flag !== 'u'
      ) {
        throw new BSONError(`The regular expression option [${flag}] is not supported`);
      }
    }
  }

  /**
   * Parses options from a string and returns them in sorted order.
   * @param {string} options
   * @returns {string}
   */
  static parseOptions(options) {
    return options ? options.split('').sort().join('') : '';
  }

  /**
   * Converts this BSONRegExp to Extended JSON.
   * If legacy is true in options, returns the legacy format.
   * @param {object} [options] Extended JSON options.
   * @returns {object} Extended JSON representation.
   */
  toExtendedJSON(options) {
    options = options || {};
    if (options.legacy) {
      return { $regex: this.pattern, $options: this.options };
    }
    return { $regularExpression: { pattern: this.pattern, options: this.options } };
  }

  /**
   * Constructs a BSONRegExp instance from Extended JSON.
   * @param {object} doc - The Extended JSON representation.
   * @returns {BSONRegExp}
   */
  static fromExtendedJSON(doc) {
    if ('$regex' in doc) {
      if (typeof doc.$regex !== 'string') {
        // For $regex query operators that already have a BSONRegExp value.
        if (doc.$regex._bsontype === 'BSONRegExp') {
          return doc;
        }
      } else {
        return new BSONRegExp(doc.$regex, BSONRegExp.parseOptions(doc.$options));
      }
    }
    if ('$regularExpression' in doc) {
      return new BSONRegExp(
        doc.$regularExpression.pattern,
        BSONRegExp.parseOptions(doc.$regularExpression.options)
      );
    }
    throw new BSONError(`Unexpected BSONRegExp EJSON object form: ${JSON.stringify(doc)}`);
  }

  /**
   * Returns a string representation for debugging.
   * @param {number} [depth]
   * @param {object} [options]
   * @param {Function} [inspect]
   * @returns {string}
   */
  inspect(depth, options, inspect) {
    const stylize = getStylizeFunction(options) || (v => v);
    inspect = inspect || defaultInspect;
    const patternStr = stylize(inspect(this.pattern), 'regexp');
    const flagsStr = stylize(inspect(this.options), 'regexp');
    return `new BSONRegExp(${patternStr}, ${flagsStr})`;
  }
}

module.exports = { BSONRegExp };
