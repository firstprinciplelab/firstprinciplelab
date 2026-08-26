"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { EventEmitter } = require("node:events");

const {REGEX, ibanRegexThroughCountryCode} = require("../regex");

const defaultContainsOptions = {
    ignoreCase: false,
    minOccurrences: 1,
};

exports.EVENT = new EventEmitter();


/**
 * Get position weight given:
 * EAN length and digit index/position
 *
 * @param {number} length
 * @param {number} index
 * @return {number}
 */
exports.getPositionWeightThroughLengthAndIndex = (length, index) => {
  if (length === CONSTANTS.LENGTH_EAN_8 || length === CONSTANTS.LENGTH_EAN_14) {
    return (index % 2 === 0) ? 3 : 1;
  }

  return (index % 2 === 0) ? 1 : 3;
}


/**
 * Calculate EAN Check Digit
 * Reference: https://en.wikipedia.org/wiki/International_Article_Number#Calculation_of_checksum_digit
 *
 * @param {string} ean
 * @return {number}
 */
exports.calculateCheckDigit  = (ean) => {
  const checksum = ean
    .slice(0, -1)
    .split('')
    .map((char, index) => Number(char) * exports.getPositionWeightThroughLengthAndIndex(ean.length, index))
    .reduce((acc, partialSum) => acc + partialSum, 0);

  const remainder = 10 - (checksum % 10);

  return remainder < 10 ? remainder : 0;
}


exports.validateField = (fieldType, value) => {
    const regex = REGEX[fieldType];
    if (!regex) {
        throw new Error(`No regex defined for field type: ${fieldType}`);
    }
    return regex.test(value);
};

/**
 * Loads locale-specific error messages from an external JSON configuration file.
 * If the file is not found or cannot be parsed, default English messages are returned.
 */
exports.loadLocaleMessages = (locale) => {
    try {
        const filePath = path.join(__dirname, "locales", `${locale}.json`);
        const data = fs.readFileSync(filePath, "utf8");
        return JSON.parse(data);
    } catch (err) {
        return {
            required: "The field {field} is required.",
            type: "The field {field} must be of type {expected}.",
            minLength: "The field {field} must be at least {min} characters long.",
            maxLength: "The field {field} must be at most {max} characters long.",
            min: "The field {field} must be at least {min}.",
            max: "The field {field} must be at most {max}.",
            regex: "The field {field} does not match the required pattern.",
            isEmail: "The field {field} must be a valid email address.",
            isEmailValid: "The field {field} must be an active valid email address.",
            custom: "The field {field} is invalid.",
            compliance: "The field {field} does not meet compliance requirements.",
            isFirstname: "The field {field} must a valid first name.",
            isLastname: "The field {field} a valid last name.",
        };
    }
};

for (let field in REGEX) {
    exports[`validate${field.charAt(0).toUpperCase() + field.slice(1)}`] = (value) => exports.validateField(field, value);
}

/**
 * Helper: Escapes HTML to prevent XSS.
 */
exports.escapeHTML = (str) => {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
};

/**
 * Default sanitizer: Trims a string and escapes HTML.
 */
exports.defaultSanitizer = (value) => exports.escapeHTML(value.trim());

exports.isRegExp = (obj) => Object.prototype.toString.call(obj) === "[object RegExp]";

exports.checkHost = (host, matches) => {
    for (let i = 0; i < matches.length; i++) {
        let match = matches[i];
        if (host === match || (isRegExp(match) && match.test(host))) {
            return true;
        }
    }
    return false;
};

/**
 * Algorithmic validation functions
 * May be used as is or implemented in the workflow of other validators.
 */

/*
 * ISO 7064 validation function
 * Called with a string of numbers (incl. check digit)
 * to validate according to ISO 7064 (MOD 11, 10).
 */
exports.iso7064Check = (str) => {
    let checkvalue = 10;
    for (let i = 0; i < str.length - 1; i++) {
        checkvalue = (parseInt(str[i], 10) + checkvalue) % 10 === 0 ? (10 * 2) % 11 : (((parseInt(str[i], 10) + checkvalue) % 10) * 2) % 11;
    }
    checkvalue = checkvalue === 1 ? 0 : 11 - checkvalue;
    return checkvalue === parseInt(str[10], 10);
};

/*
 * Luhn (mod 10) validation function
 * Called with a string of numbers (incl. check digit)
 * to validate according to the Luhn algorithm.
 */
exports.luhnCheck = (str) => {
    let checksum = 0;
    let second = false;
    for (let i = str.length - 1; i >= 0; i--) {
        if (second) {
            const product = parseInt(str[i], 10) * 2;
            if (product > 9) {
                // sum digits of product and add to checksum
                checksum += product
                    .toString()
                    .split("")
                    .map((a) => parseInt(a, 10))
                    .reduce((a, b) => a + b, 0);
            } else {
                checksum += product;
            }
        } else {
            checksum += parseInt(str[i], 10);
        }
        second = !second;
    }
    return checksum % 10 === 0;
};

/*
 * Reverse TIN multiplication and summation helper function
 * Called with an array of single-digit integers and a base multiplier
 * to calculate the sum of the digits multiplied in reverse.
 * Normally used in variations of MOD 11 algorithmic checks.
 */
exports.reverseMultiplyAndSum = (digits, base) => {
    let total = 0;
    for (let i = 0; i < digits.length; i++) {
        total += digits[i] * (base - i);
    }
    return total;
};

/*
 * Verhoeff validation helper function
 * Called with a string of numbers
 * to validate according to the Verhoeff algorithm.
 */
exports.verhoeffCheck = (str) => {
    const d_table = [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
        [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
        [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
        [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
        [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
        [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
        [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
        [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
        [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
    ];

    const p_table = [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
        [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
        [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
        [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
        [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
        [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
        [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
    ];

    // Copy (to prevent replacement) and reverse
    const str_copy = str.split("").reverse().join("");
    let checksum = 0;
    for (let i = 0; i < str_copy.length; i++) {
        checksum = d_table[checksum][p_table[i % 8][parseInt(str_copy[i], 10)]];
    }
    return checksum === 0;
};

exports.assertString = (input) => {
    if (input === undefined || input === null) throw new TypeError(`Expected a string but received a ${input}`);
    if (input.constructor.name !== "String") throw new TypeError(`Expected a string but received a ${input.constructor.name}`);
};

exports.arrayIncludes = (arr, val) => arr.some((arrVal) => val === arrVal);

exports.stringIncludes = (str, val) => str.indexOf(val) !== -1;

exports.merge = (obj = {}, defaults) => {
    for (const key in defaults) {
        if (typeof obj[key] === "undefined") {
            obj[key] = defaults[key];
        }
    }
    return obj;
};

/**
 * Build RegExp object from an array
 * of multiple/multi-line regexp parts
 *
 * @param {string[]} parts
 * @param {string} flags
 * @return {object} - RegExp object
 */
exports.multilineRegexp = (parts, flags) => {
    const regexpAsStringLiteral = parts.join("");

    return new RegExp(regexpAsStringLiteral, flags);
};
exports.isNullOrUndefined = (value) => value === null || value === undefined;

exports.toString = (input) => {
    if (typeof input === "object" && input !== null) {
        if (typeof input.toString === "function") {
            input = input.toString();
        } else {
            input = "[object Object]";
        }
    } else if (input === null || typeof input === "undefined" || (isNaN(input) && !input.length)) {
        input = "";
    }
    return String(input);
};

exports.typeOf = (input) => {
    const rawObject = Object.prototype.toString.call(input).toLowerCase();
    const typeOfRegex = /\[object (.*)]/g;
    const type = typeOfRegex.exec(rawObject)[1];
    return type;
};

exports.blacklist = (str, chars) => {
    exports.assertString(str);
    return str.replace(new RegExp(`[${chars}]+`, "g"), "");
};
exports.assertString = (str) => {
    if (typeof str !== "string") {
        throw new Error("Expected a string");
    }
};

exports.contains = (str, elem, options) => {
    exports.assertString(str);
    options = exports.merge(options, defaultContainsOptions);

    if (options.ignoreCase) {
        return str.toLowerCase().split(exports.toString(elem).toLowerCase()).length > options.minOccurrences;
    }

    return str.split(exports.toString(elem)).length > options.minOccurrences;
};

exports.equals = (str, comparison) => {
    exports.assertString(str);
    return str === comparison;
};

exports.escape = (str) => {
    exports.assertString(str);
    return str.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\//g, "&#x2F;").replace(/\\/g, "&#x5C;").replace(/`/g, "&#96;");
};

exports.zip = (date, format) => {
  const zippedArr = [],
    len = Math.max(date.length, format.length);

  for (let i = 0; i < len; i++) {
    zippedArr.push([date[i], format[i]]);
  }

  return zippedArr;
}


/**
 * Check if the country codes passed are valid using the
 * REGEX.ibanRegexThroughCountryCode as a reference
 *
 * @param {array} countryCodeArray
 * @return {boolean}
 */

exports.hasOnlyValidCountryCodes = (countryCodeArray)  => {
  const countryCodeArrayFilteredWithObjectIbanCode = countryCodeArray
    .filter(countryCode => !(countryCode in ibanRegexThroughCountryCode));

  if (countryCodeArrayFilteredWithObjectIbanCode.length > 0) {
    return false;
  }

  return true;
}

/**
 * Check whether string has correct universal IBAN format
 * The IBAN consists of up to 34 alphanumeric characters, as follows:
 * Country Code using ISO 3166-1 alpha-2, two letters
 * check digits, two digits and
 * Basic Bank Account Number (BBAN), up to 30 alphanumeric characters.
 * NOTE: Permitted IBAN characters are: digits [0-9] and the 26 latin alphabetic [A-Z]
 *
 * @param {string} str - string under validation
 * @param {object} options - object to pass the countries to be either whitelisted or blacklisted
 * @return {boolean}
 */
exports.hasValidIbanFormat = (str, options)  => {
  // Strip white spaces and hyphens
  const strippedStr = str.replace(/[\s\-]+/gi, '').toUpperCase();
  const isoCountryCode = strippedStr.slice(0, 2).toUpperCase();

  const isoCountryCodeInIbanRegexCodeObject = isoCountryCode in REGEX.ibanRegexThroughCountryCode;

  if (options.whitelist) {
    if (!hasOnlyValidCountryCodes(options.whitelist)) {
      return false;
    }

    const isoCountryCodeInWhiteList = exports.stringIncludes(options.whitelist, isoCountryCode);

    if (!isoCountryCodeInWhiteList) {
      return false;
    }
  }

  if (options.blacklist) {
    const isoCountryCodeInBlackList = exports.stringIncludes(options.blacklist, isoCountryCode);

    if (isoCountryCodeInBlackList) {
      return false;
    }
  }

  return (isoCountryCodeInIbanRegexCodeObject) &&
    ibanRegexThroughCountryCode[isoCountryCode].test(strippedStr);
}


exports.isValidDate = (str) => {
  // str must have passed the ISO8601 check
  // this check is meant to catch invalid dates
  // like 2009-02-31
  // first check for ordinal dates
  const ordinalMatch = str.match(/^(\d{4})-?(\d{3})([ T]{1}\.*|$)/);
  if (ordinalMatch) {
    const oYear = Number(ordinalMatch[1]);
    const oDay = Number(ordinalMatch[2]);
    // if is leap year
    if ((oYear % 4 === 0 && oYear % 100 !== 0) || oYear % 400 === 0) return oDay <= 366;
    return oDay <= 365;
  }
  const match = str.match(/(\d{4})-?(\d{0,2})-?(\d*)/).map(Number);
  const year = match[1];
  const month = match[2];
  const day = match[3];
  const monthString = month ? `0${month}`.slice(-2) : month;
  const dayString = day ? `0${day}`.slice(-2) : day;

  // create a date object and compare
  const d = new Date(`${year}-${monthString || '01'}-${dayString || '01'}`);
  if (month && day) {
    return d.getUTCFullYear() === year
      && (d.getUTCMonth() + 1) === month
      && d.getUTCDate() === day;
  }
  return true;
};


/**
   * Check whether string has valid IBAN Checksum
   * by performing basic mod-97 operation and
   * the remainder should equal 1
   * -- Start by rearranging the IBAN by moving the four initial characters to the end of the string
   * -- Replace each letter in the string with two digits, A -> 10, B = 11, Z = 35
   * -- Interpret the string as a decimal integer and
   * -- compute the remainder on division by 97 (mod 97)
   * Reference: https://en.wikipedia.org/wiki/International_Bank_Account_Number
   *
   * @param {string} str
   * @return {boolean}
   */
exports.hasValidIbanChecksum = (str) => {
  const strippedStr = str.replace(/[^A-Z0-9]+/gi, '').toUpperCase(); // Keep only digits and A-Z latin alphabetic
  const rearranged = strippedStr.slice(4) + strippedStr.slice(0, 4);
  const alphaCapsReplacedWithDigits = rearranged.replace(/[A-Z]/g, char => char.charCodeAt(0) - 55);

  const remainder = alphaCapsReplacedWithDigits.match(/\d{1,7}/g)
    .reduce((acc, value) => Number(acc + value) % 97, '');

  return remainder === 1;
}

exports.parseMailtoQueryString = (queryString) =>  {
  const allowedParams = new Set(['subject', 'body', 'cc', 'bcc']),
    query = { cc: '', bcc: '' };
  let isParseFailed = false;

  const queryParams = queryString.split('&');

  if (queryParams.length > 4) {
    return false;
  }

  for (const q of queryParams) {
    const [key, value] = q.split('=');

    // checked for invalid and duplicated query params
    if (key && !allowedParams.has(key)) {
      isParseFailed = true;
      break;
    }

    if (value && (key === 'cc' || key === 'bcc')) {
      query[key] = value;
    }

    if (key) {
      allowedParams.delete(key);
    }
  }

  return isParseFailed ? false : query;
}




