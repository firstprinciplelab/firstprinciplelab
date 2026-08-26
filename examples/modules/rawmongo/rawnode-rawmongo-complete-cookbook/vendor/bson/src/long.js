const  { BSONValue } = require('./bson-value');
const  { BSONError } = require('./error');
const  { defaultInspect } = require('./parser/utils');
const   StringUtils = require('./utils/string-utils');

// wasm optimizations for 64-bit multiplication and division
let wasm = undefined;
try {
  wasm = new WebAssembly.Instance(
    new WebAssembly.Module(
      // prettier-ignore
      new Uint8Array([
        0,97,115,109,1,0,0,0,1,13,2,96,0,1,127,96,4,127,127,127,127,1,127,3,7,6,0,1,1,1,1,1,
        6,6,1,127,1,65,0,11,7,50,6,3,109,117,108,0,1,5,100,105,118,95,115,0,2,5,100,105,118,95,117,0,3,
        5,114,101,109,95,115,0,4,5,114,101,109,95,117,0,5,8,103,101,116,95,104,105,103,104,0,0,10,
        191,1,6,4,0,35,0,11,36,1,1,126,32,0,173,32,1,173,66,32,134,132,32,2,173,32,3,173,66,32,134,132,126,34,4,66,32,135,167,36,0,32,4,167,11,36,1,1,126,32,0,173,32,1,173,66,32,134,132,32,2,173,32,3,173,66,32,134,132,127,34,4,66,32,135,167,36,0,32,4,167,11,36,1,1,126,32,0,173,32,1,173,66,32,134,132,32,2,173,32,3,173,66,32,134,132,128,34,4,66,32,135,167,36,0,32,4,167,11,36,1,1,126,32,0,173,32,1,173,66,32,134,132,32,2,173,32,3,173,66,32,134,132,129,34,4,66,32,135,167,36,0,32,4,167,11,36,1,1,126,32,0,173,32,1,173,66,32,134,132,32,2,173,32,3,173,66,32,134,132,130,34,4,66,32,135,167,36,0,32,4,167,11
      ])
    ),
    {}
  ).exports;
} catch {
  // no wasm support available
}

const TWO_PWR_16_DBL = 1 << 16;
const TWO_PWR_24_DBL = 1 << 24;
const TWO_PWR_32_DBL = TWO_PWR_16_DBL * TWO_PWR_16_DBL;
const TWO_PWR_64_DBL = TWO_PWR_32_DBL * TWO_PWR_32_DBL;
const TWO_PWR_63_DBL = TWO_PWR_64_DBL / 2;

// Caches for small integers.
const INT_CACHE = {};
const UINT_CACHE = {};

const MAX_INT64_STRING_LENGTH = 20;
const DECIMAL_REG_EX = /^(\+?0|(\+|-)?[1-9][0-9]*)$/;

class Long extends BSONValue {
  get _bsontype() {
    return 'Long';
  }

  get __isLong__() {
    return true;
  }

  /**
   * Constructs a 64-bit two's-complement integer.
   * Can be called with:
   *   - (low: number, high?: number, unsigned?: boolean)
   *   - (value: bigint, unsigned?: boolean)
   *   - (value: string, unsigned?: boolean)
   */
  constructor(lowOrValue = 0, highOrUnsigned, unsigned) {
    super();
    const unsignedBool =
      typeof highOrUnsigned === 'boolean' ? highOrUnsigned : Boolean(unsigned);
    const high = typeof highOrUnsigned === 'number' ? highOrUnsigned : 0;
    let res;
    if (typeof lowOrValue === 'string') {
      res = Long.fromString(lowOrValue, unsignedBool);
    } else if (typeof lowOrValue === 'bigint') {
      res = Long.fromBigInt(lowOrValue, unsignedBool);
    } else {
      res = { low: lowOrValue | 0, high: high | 0, unsigned: unsignedBool };
    }
    this.low = res.low;
    this.high = res.high;
    this.unsigned = res.unsigned;
  }

  static TWO_PWR_24 = Long.fromInt(TWO_PWR_24_DBL);

  static MAX_UNSIGNED_VALUE = Long.fromBits(0xffffffff, 0xffffffff, true);
  static ZERO = Long.fromInt(0);
  static UZERO = Long.fromInt(0, true);
  static ONE = Long.fromInt(1);
  static UONE = Long.fromInt(1, true);
  static NEG_ONE = Long.fromInt(-1);
  static MAX_VALUE = Long.fromBits(0xffffffff, 0x7fffffff, false);
  static MIN_VALUE = Long.fromBits(0, 0x80000000, false);

  static fromBits(lowBits, highBits, unsigned) {
    return new Long(lowBits, highBits, unsigned);
  }

  static fromInt(value, unsigned) {
    let cache;
    if (unsigned) {
      value >>>= 0;
      if (0 <= value && value < 256) {
        if (UINT_CACHE[value] !== undefined) return UINT_CACHE[value];
      }
      const obj = Long.fromBits(value, (value | 0) < 0 ? -1 : 0, true);
      if (0 <= value && value < 256) UINT_CACHE[value] = obj;
      return obj;
    } else {
      value |= 0;
      if (-128 <= value && value < 128) {
        if (INT_CACHE[value] !== undefined) return INT_CACHE[value];
      }
      const obj = Long.fromBits(value, value < 0 ? -1 : 0, false);
      if (-128 <= value && value < 128) INT_CACHE[value] = obj;
      return obj;
    }
  }

  static fromNumber(value, unsigned) {
    if (isNaN(value)) return unsigned ? Long.UZERO : Long.ZERO;
    if (unsigned) {
      if (value < 0) return Long.UZERO;
      if (value >= TWO_PWR_64_DBL) return Long.MAX_UNSIGNED_VALUE;
    } else {
      if (value <= -TWO_PWR_63_DBL) return Long.MIN_VALUE;
      if (value + 1 >= TWO_PWR_63_DBL) return Long.MAX_VALUE;
    }
    if (value < 0) return Long.fromNumber(-value, unsigned).neg();
    return Long.fromBits(value % TWO_PWR_32_DBL | 0, (value / TWO_PWR_32_DBL) | 0, unsigned);
  }

  static fromBigInt(value, unsigned) {
    const FROM_BIGINT_BIT_MASK = BigInt(0xffffffff);
    const FROM_BIGINT_BIT_SHIFT = BigInt(32);
    return new Long(
      Number(value & FROM_BIGINT_BIT_MASK),
      Number((value >> FROM_BIGINT_BIT_SHIFT) & FROM_BIGINT_BIT_MASK),
      unsigned
    );
  }

  // Parses with native BigInt so every radix and every 64-bit boundary is exact.
  // The frozen v1 compatibility package retains the historical implementation.
  static _fromString(str, unsigned, radix) {
    if (typeof str !== 'string') str = String(str);
    if (str.length === 0) throw new BSONError('empty string');
    if (!Number.isInteger(radix) || radix < 2 || radix > 36) throw new BSONError('radix');

    let index = 0;
    let negative = false;
    if (str[0] === '-' || str[0] === '+') {
      negative = str[0] === '-';
      index = 1;
    }
    if (index === str.length) throw new BSONError('empty string');

    const base = BigInt(radix);
    let value = 0n;
    for (; index < str.length; index++) {
      const code = str.charCodeAt(index);
      let digit;
      if (code >= 48 && code <= 57) digit = code - 48;
      else if (code >= 65 && code <= 90) digit = code - 65 + 10;
      else if (code >= 97 && code <= 122) digit = code - 97 + 10;
      else throw new BSONError(`invalid digit '${str[index]}' for radix ${radix}`);
      if (digit >= radix) throw new BSONError(`invalid digit '${str[index]}' for radix ${radix}`);
      value = value * base + BigInt(digit);
    }

    if (negative) value = -value;
    return Long.fromBigInt(BigInt.asUintN(64, value), unsigned);
  }

  static fromStringStrict(str, unsignedOrRadix, radix) {
    let unsigned = false;
    if (typeof unsignedOrRadix === 'number') {
      radix = unsignedOrRadix;
      unsignedOrRadix = false;
    } else {
      unsigned = !!unsignedOrRadix;
    }
    radix = radix === undefined ? 10 : radix;
    if (str.trim() !== str) {
      throw new BSONError(`Input: '${str}' contains leading and/or trailing whitespace`);
    }
    if (!StringUtils.validateStringCharacters(str, radix)) {
      throw new BSONError(`Input: '${str}' contains invalid characters for radix: ${radix}`);
    }
    const cleanedStr = StringUtils.removeLeadingZerosAndExplicitPlus(str);
    const result = Long._fromString(cleanedStr, unsigned, radix);
    if (result.toString(radix).toLowerCase() !== cleanedStr.toLowerCase()) {
      throw new BSONError(
        `Input: ${str} is not representable as ${result.unsigned ? 'an unsigned' : 'a signed'} 64-bit Long` +
        (radix != null ? ` with radix: ${radix}` : '')
      );
    }
    return result;
  }

  static fromString(str, unsignedOrRadix, radix) {
    let unsigned = false;
    if (typeof unsignedOrRadix === 'number') {
      radix = unsignedOrRadix;
      unsignedOrRadix = false;
    } else {
      unsigned = !!unsignedOrRadix;
    }
    radix = radix === undefined ? 10 : radix;
    if (str === 'NaN' && radix < 24) {
      return Long.ZERO;
    } else if ((str === 'Infinity' || str === '+Infinity' || str === '-Infinity') && radix < 35) {
      return Long.ZERO;
    }
    return Long._fromString(str, unsigned, radix);
  }

  static fromBytes(bytes, unsigned, le) {
    return le ? Long.fromBytesLE(bytes, unsigned) : Long.fromBytesBE(bytes, unsigned);
  }

  static fromBytesLE(bytes, unsigned) {
    return new Long(
      bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24),
      bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24),
      unsigned
    );
  }

  static fromBytesBE(bytes, unsigned) {
    return new Long(
      (bytes[4] << 24) | (bytes[5] << 16) | (bytes[6] << 8) | bytes[7],
      (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3],
      unsigned
    );
  }

  static isLong(value) {
    return (
      value != null &&
      typeof value === 'object' &&
      '__isLong__' in value &&
      value.__isLong__ === true
    );
  }

  static fromValue(val, unsigned) {
    if (typeof val === 'number') return Long.fromNumber(val, unsigned);
    if (typeof val === 'string') return Long.fromString(val, unsigned);
    return Long.fromBits(
      val.low,
      val.high,
      typeof unsigned === 'boolean' ? unsigned : val.unsigned
    );
  }

  add(addend) {
    if (!Long.isLong(addend)) addend = Long.fromValue(addend);
    const a48 = this.high >>> 16;
    const a32 = this.high & 0xffff;
    const a16 = this.low >>> 16;
    const a00 = this.low & 0xffff;
    const b48 = addend.high >>> 16;
    const b32 = addend.high & 0xffff;
    const b16 = addend.low >>> 16;
    const b00 = addend.low & 0xffff;
    let c48 = 0, c32 = 0, c16 = 0, c00 = 0;
    c00 += a00 + b00;
    c16 += c00 >>> 16;
    c00 &= 0xffff;
    c16 += a16 + b16;
    c32 += c16 >>> 16;
    c16 &= 0xffff;
    c32 += a32 + b32;
    c48 += c32 >>> 16;
    c32 &= 0xffff;
    return Long.fromBits((c16 << 16) | c00, (c48 << 16) | c32, this.unsigned);
  }

  and(other) {
    if (!Long.isLong(other)) other = Long.fromValue(other);
    return Long.fromBits(this.low & other.low, this.high & other.high, this.unsigned);
  }

  compare(other) {
    if (!Long.isLong(other)) other = Long.fromValue(other);
    if (this.eq(other)) return 0;
    const thisNeg = this.isNegative();
    const otherNeg = other.isNegative();
    if (thisNeg && !otherNeg) return -1;
    if (!thisNeg && otherNeg) return 1;
    if (!this.unsigned) return this.sub(other).isNegative() ? -1 : 1;
    return (other.high >>> 0 > this.high >>> 0 ||
      (other.high === this.high && other.low >>> 0 > this.low >>> 0))
      ? -1
      : 1;
  }

  comp(other) {
    return this.compare(other);
  }

  divide(divisor) {
    if (!Long.isLong(divisor)) divisor = Long.fromValue(divisor);
    if (divisor.isZero()) throw new BSONError('division by zero');
    if (wasm) {
      if (
        !this.unsigned &&
        this.high === -0x80000000 &&
        divisor.low === -1 &&
        divisor.high === -1
      ) {
        return this;
      }
      const low = (this.unsigned ? wasm.div_u : wasm.div_s)(
        this.low,
        this.high,
        divisor.low,
        divisor.high
      );
      return Long.fromBits(low, wasm.get_high(), this.unsigned);
    }
    if (this.isZero()) return this.unsigned ? Long.UZERO : Long.ZERO;
    let approx, rem, res;
    if (!this.unsigned) {
      if (this.eq(Long.MIN_VALUE)) {
        if (divisor.eq(Long.ONE) || divisor.eq(Long.NEG_ONE)) return Long.MIN_VALUE;
        else if (divisor.eq(Long.MIN_VALUE)) return Long.ONE;
        else {
          const halfThis = this.shr(1);
          approx = halfThis.div(divisor).shl(1);
          if (approx.eq(Long.ZERO)) {
            return divisor.isNegative() ? Long.ONE : Long.NEG_ONE;
          } else {
            rem = this.sub(divisor.mul(approx));
            res = approx.add(rem.div(divisor));
            return res;
          }
        }
      } else if (divisor.eq(Long.MIN_VALUE)) return this.unsigned ? Long.UZERO : Long.ZERO;
      if (this.isNegative()) {
        if (divisor.isNegative()) return this.neg().div(divisor.neg());
        return this.neg().div(divisor).neg();
      } else if (divisor.isNegative()) return this.div(divisor.neg()).neg();
      res = Long.ZERO;
    } else {
      if (!divisor.unsigned) divisor = divisor.toUnsigned();
      if (divisor.gt(this)) return Long.UZERO;
      if (divisor.gt(this.shru(1))) return Long.UONE;
      res = Long.UZERO;
    }
    rem = this;
    while (rem.gte(divisor)) {
      approx = Math.max(1, Math.floor(rem.toNumber() / divisor.toNumber()));
      const log2 = Math.ceil(Math.log(approx) / Math.LN2);
      const delta = log2 <= 48 ? 1 : Math.pow(2, log2 - 48);
      let approxRes = Long.fromNumber(approx);
      let approxRem = approxRes.mul(divisor);
      while (approxRem.isNegative() || approxRem.gt(rem)) {
        approx -= delta;
        approxRes = Long.fromNumber(approx, this.unsigned);
        approxRem = approxRes.mul(divisor);
      }
      if (approxRes.isZero()) approxRes = Long.ONE;
      res = res.add(approxRes);
      rem = rem.sub(approxRem);
    }
    return res;
  }

  div(divisor) {
    return this.divide(divisor);
  }

  equals(other) {
    if (!Long.isLong(other)) other = Long.fromValue(other);
    if (this.unsigned !== other.unsigned && (this.high >>> 31 === 1 && other.high >>> 31 === 1))
      return false;
    return this.high === other.high && this.low === other.low;
  }

  eq(other) {
    return this.equals(other);
  }

  getHighBits() {
    return this.high;
  }

  getHighBitsUnsigned() {
    return this.high >>> 0;
  }

  getLowBits() {
    return this.low;
  }

  getLowBitsUnsigned() {
    return this.low >>> 0;
  }

  getNumBitsAbs() {
    if (this.isNegative()) {
      return this.eq(Long.MIN_VALUE) ? 64 : this.neg().getNumBitsAbs();
    }
    const val = this.high !== 0 ? this.high : this.low;
    let bit;
    for (bit = 31; bit > 0; bit--) {
      if ((val & (1 << bit)) !== 0) break;
    }
    return this.high !== 0 ? bit + 33 : bit + 1;
  }

  greaterThan(other) {
    return this.comp(other) > 0;
  }

  gt(other) {
    return this.greaterThan(other);
  }

  greaterThanOrEqual(other) {
    return this.comp(other) >= 0;
  }

  gte(other) {
    return this.greaterThanOrEqual(other);
  }

  ge(other) {
    return this.greaterThanOrEqual(other);
  }

  isEven() {
    return (this.low & 1) === 0;
  }

  isNegative() {
    return !this.unsigned && this.high < 0;
  }

  isOdd() {
    return (this.low & 1) === 1;
  }

  isPositive() {
    return this.unsigned || this.high >= 0;
  }

  isZero() {
    return this.high === 0 && this.low === 0;
  }

  lessThan(other) {
    return this.comp(other) < 0;
  }

  lt(other) {
    return this.lessThan(other);
  }

  lessThanOrEqual(other) {
    return this.comp(other) <= 0;
  }

  lte(other) {
    return this.lessThanOrEqual(other);
  }

  modulo(divisor) {
    if (!Long.isLong(divisor)) divisor = Long.fromValue(divisor);
    if (wasm) {
      const low = (this.unsigned ? wasm.rem_u : wasm.rem_s)(this.low, this.high, divisor.low, divisor.high);
      return Long.fromBits(low, wasm.get_high(), this.unsigned);
    }
    return this.sub(this.div(divisor).mul(divisor));
  }

  mod(divisor) {
    return this.modulo(divisor);
  }

  rem(divisor) {
    return this.modulo(divisor);
  }

  multiply(multiplier) {
    if (this.isZero()) return Long.ZERO;
    if (!Long.isLong(multiplier)) multiplier = Long.fromValue(multiplier);
    if (wasm) {
      const low = wasm.mul(this.low, this.high, multiplier.low, multiplier.high);
      return Long.fromBits(low, wasm.get_high(), this.unsigned);
    }
    if (multiplier.isZero()) return Long.ZERO;
    if (this.eq(Long.MIN_VALUE)) return multiplier.isOdd() ? Long.MIN_VALUE : Long.ZERO;
    if (multiplier.eq(Long.MIN_VALUE)) return this.isOdd() ? Long.MIN_VALUE : Long.ZERO;
    if (this.isNegative()) {
      if (multiplier.isNegative()) return this.neg().mul(multiplier.neg());
      else return this.neg().mul(multiplier).neg();
    } else if (multiplier.isNegative()) {
      return this.mul(multiplier.neg()).neg();
    }
    const a48 = this.high >>> 16;
    const a32 = this.high & 0xffff;
    const a16 = this.low >>> 16;
    const a00 = this.low & 0xffff;
    const b48 = multiplier.high >>> 16;
    const b32 = multiplier.high & 0xffff;
    const b16 = multiplier.low >>> 16;
    const b00 = multiplier.low & 0xffff;
    let c48 = 0, c32 = 0, c16 = 0, c00 = 0;
    c00 += a00 * b00;
    c16 += c00 >>> 16;
    c00 &= 0xffff;
    c16 += a16 * b00;
    c32 += c16 >>> 16;
    c16 &= 0xffff;
    c16 += a00 * b16;
    c32 += c16 >>> 16;
    c16 &= 0xffff;
    c32 += a32 * b00;
    c48 += c32 >>> 16;
    c32 &= 0xffff;
    c32 += a16 * b16;
    c48 += c32 >>> 16;
    c32 &= 0xffff;
    c32 += a00 * b32;
    c48 += c32 >>> 16;
    c32 &= 0xffff;
    c48 += a48 * b00 + a32 * b16 + a16 * b32 + a00 * b48;
    c48 &= 0xffff;
    return Long.fromBits((c16 << 16) | c00, (c48 << 16) | c32, this.unsigned);
  }

  mul(multiplier) {
    return this.multiply(multiplier);
  }

  negate() {
    if (!this.unsigned && this.eq(Long.MIN_VALUE)) return Long.MIN_VALUE;
    return this.not().add(Long.ONE);
  }

  neg() {
    return this.negate();
  }

  not() {
    return Long.fromBits(~this.low, ~this.high, this.unsigned);
  }

  notEquals(other) {
    return !this.equals(other);
  }

  neq(other) {
    return this.notEquals(other);
  }

  ne(other) {
    return this.notEquals(other);
  }

  or(other) {
    if (!Long.isLong(other)) other = Long.fromValue(other);
    return Long.fromBits(this.low | other.low, this.high | other.high, this.unsigned);
  }

  shiftLeft(numBits) {
    if (Long.isLong(numBits)) numBits = numBits.toInt();
    numBits &= 63;
    if (numBits === 0) return this;
    else if (numBits < 32)
      return Long.fromBits(
        this.low << numBits,
        (this.high << numBits) | (this.low >>> (32 - numBits)),
        this.unsigned
      );
    else return Long.fromBits(0, this.low << (numBits - 32), this.unsigned);
  }

  shl(numBits) {
    return this.shiftLeft(numBits);
  }

  shiftRight(numBits) {
    if (Long.isLong(numBits)) numBits = numBits.toInt();
    numBits &= 63;
    if (numBits === 0) return this;
    else if (numBits < 32)
      return Long.fromBits(
        (this.low >>> numBits) | (this.high << (32 - numBits)),
        this.high >> numBits,
        this.unsigned
      );
    else return Long.fromBits(this.high >> (numBits - 32), this.high >= 0 ? 0 : -1, this.unsigned);
  }

  shr(numBits) {
    return this.shiftRight(numBits);
  }

  shiftRightUnsigned(numBits) {
    if (Long.isLong(numBits)) numBits = numBits.toInt();
    numBits &= 63;
    if (numBits === 0) return this;
    else {
      const high = this.high;
      if (numBits < 32) {
        const low = this.low;
        return Long.fromBits(
          (low >>> numBits) | (high << (32 - numBits)),
          high >>> numBits,
          this.unsigned
        );
      } else if (numBits === 32) return Long.fromBits(high, 0, this.unsigned);
      else return Long.fromBits(high >>> (numBits - 32), 0, this.unsigned);
    }
  }

  shr_u(numBits) {
    return this.shiftRightUnsigned(numBits);
  }

  shru(numBits) {
    return this.shiftRightUnsigned(numBits);
  }

  subtract(subtrahend) {
    if (!Long.isLong(subtrahend)) subtrahend = Long.fromValue(subtrahend);
    return this.add(subtrahend.neg());
  }

  sub(subtrahend) {
    return this.subtract(subtrahend);
  }

  toInt() {
    return this.unsigned ? this.low >>> 0 : this.low;
  }

  toNumber() {
    if (this.unsigned) return (this.high >>> 0) * TWO_PWR_32_DBL + (this.low >>> 0);
    return this.high * TWO_PWR_32_DBL + (this.low >>> 0);
  }

  toBigInt() {
    const bits = (BigInt(this.high >>> 0) << 32n) | BigInt(this.low >>> 0);
    return this.unsigned ? bits : BigInt.asIntN(64, bits);
  }

  toBytes(le) {
    return le ? this.toBytesLE() : this.toBytesBE();
  }

  toBytesLE() {
    const hi = this.high, lo = this.low;
    return [
      lo & 0xff,
      (lo >>> 8) & 0xff,
      (lo >>> 16) & 0xff,
      lo >>> 24,
      hi & 0xff,
      (hi >>> 8) & 0xff,
      (hi >>> 16) & 0xff,
      hi >>> 24
    ];
  }

  toBytesBE() {
    const hi = this.high, lo = this.low;
    return [
      hi >>> 24,
      (hi >>> 16) & 0xff,
      (hi >>> 8) & 0xff,
      hi & 0xff,
      lo >>> 24,
      (lo >>> 16) & 0xff,
      (lo >>> 8) & 0xff,
      lo & 0xff
    ];
  }

  toSigned() {
    if (!this.unsigned) return this;
    return Long.fromBits(this.low, this.high, false);
  }

  toString(radix) {
    radix = radix || 10;
    if (!Number.isInteger(radix) || radix < 2 || radix > 36) throw new BSONError('radix');
    return this.toBigInt().toString(radix);
  }

  toUnsigned() {
    if (this.unsigned) return this;
    return Long.fromBits(this.low, this.high, true);
  }

  xor(other) {
    if (!Long.isLong(other)) other = Long.fromValue(other);
    return Long.fromBits(this.low ^ other.low, this.high ^ other.high, this.unsigned);
  }

  toExtendedJSON(options) {
    if (options && options.relaxed) return this.toNumber();
    return { $numberLong: this.toString() };
  }

  static fromExtendedJSON(doc, options) {
    const { useBigInt64 = false, relaxed = true } = Object.assign({}, options);
    if (doc.$numberLong.length > MAX_INT64_STRING_LENGTH) {
      throw new BSONError('$numberLong string is too long');
    }
    if (!DECIMAL_REG_EX.test(doc.$numberLong)) {
      throw new BSONError(`$numberLong string "${doc.$numberLong}" is in an invalid format`);
    }
    if (useBigInt64) {
      const bigIntResult = BigInt(doc.$numberLong);
      return BigInt.asIntN(64, bigIntResult);
    }
    const longResult = Long.fromString(doc.$numberLong);
    if (relaxed) {
      return longResult.toNumber();
    }
    return longResult;
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    const longVal = inspectFn(this.toString(), options);
    const unsignedVal = this.unsigned ? `, ${inspectFn(this.unsigned, options)}` : '';
    return `new Long(${longVal}${unsignedVal})`;
  }
}

module.exports = { Long };
