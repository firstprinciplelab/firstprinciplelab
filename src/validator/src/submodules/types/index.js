"use strict";

const { assertString, arrayIncludes, stringIncludes, merge, zip, isNullOrUndefined, calculateCheckDigit, checkHost, hasOnlyValidCountryCodes, hasValidIbanFormat, hasValidIbanChecksum, toString, isValidDate, parseMailtoQueryString,multilineRegexp} = require("../helpers");
const { REGEX, cards, currencyRegex, validDateFormat, decimalRegExp, validateDisplayName, ibanRegexThroughCountryCode } = require("../regex");
const CONSTANTS = require("../../constants");

const defaultBase32Options = {
    crockford: false,
};

const defaultOptions = { loose: false };
const strictBooleans = ["true", "false", "1", "0"];
const looseBooleans = [...strictBooleans, "yes", "no"];

const allCards = (() => {
    const tmpCardsArray = [];
    for (const cardProvider in cards) {
        // istanbul ignore else
        if (cards.hasOwnProperty(cardProvider)) {
            tmpCardsArray.push(cards[cardProvider]);
        }
    }
    return tmpCardsArray;
})();

const default_date_options = {
    format: "YYYY/MM/DD",
    delimiters: ["/", "-"],
    strictMode: false,
};

const default_decimal_options = {
    force_decimal: false,
    decimal_digits: "1,",
    locale: "en-US",
};

const blacklist = ["", "-", "+"];

const default_is_empty_options = {
    ignore_whitespace: false,
};


const default_is_float_options = {
    locale: "en-US",
};

const defaultContainsOptions = {
  ignoreCase: false,
  minOccurrences: 1,
};


const default_json_options = {
  allow_primitives: false,
};


const defaultLatLongOptions = {
  checkDMS: false,
};


/*
  = 3ALPHA              ; selected ISO 639 codes
    *2("-" 3ALPHA)      ; permanently reserved
 */
const extlang = '([A-Za-z]{3}(-[A-Za-z]{3}){0,2})';

/*
  = 2*3ALPHA            ; shortest ISO 639 code
    ["-" extlang]       ; sometimes followed by
                        ; extended language subtags
  / 4ALPHA              ; or reserved for future use
  / 5*8ALPHA            ; or registered language subtag
 */
const language = `(([a-zA-Z]{2,3}(-${extlang})?)|([a-zA-Z]{5,8}))`;

/*
  = 4ALPHA              ; ISO 15924 code
 */
const script = '([A-Za-z]{4})';

/*
  = 2ALPHA              ; ISO 3166-1 code
  / 3DIGIT              ; UN M.49 code
 */
const region = '([A-Za-z]{2}|\\d{3})';

/*
  = 5*8alphanum         ; registered variants
  / (DIGIT 3alphanum)
 */
const variant = '([A-Za-z0-9]{5,8}|(\\d[A-Z-a-z0-9]{3}))';

/*
  = DIGIT               ; 0 - 9
  / %x41-57             ; A - W
  / %x59-5A             ; Y - Z
  / %x61-77             ; a - w
  / %x79-7A             ; y - z
 */
const singleton = '(\\d|[A-W]|[Y-Z]|[a-w]|[y-z])';

/*
  = singleton 1*("-" (2*8alphanum))
                        ; Single alphanumerics
                        ; "x" reserved for private use
 */
const extension = `(${singleton}(-[A-Za-z0-9]{2,8})+)`;

/*
  = "x" 1*("-" (1*8alphanum))
 */
const privateuse = '(x(-[A-Za-z0-9]{1,8})+)';

// irregular tags do not match the 'langtag' production and would not
// otherwise be considered 'well-formed'. These tags are all valid, but
// most are deprecated in favor of more modern subtags or subtag combination

const irregular = '((en-GB-oed)|(i-ami)|(i-bnn)|(i-default)|(i-enochian)|' +
    '(i-hak)|(i-klingon)|(i-lux)|(i-mingo)|(i-navajo)|(i-pwn)|(i-tao)|' +
    '(i-tay)|(i-tsu)|(sgn-BE-FR)|(sgn-BE-NL)|(sgn-CH-DE))';

// regular tags match the 'langtag' production, but their subtags are not
// extended language or variant subtags: their meaning is defined by
// their registration and all of these are deprecated in favor of a more
// modern subtag or sequence of subtags

const regular = '((art-lojban)|(cel-gaulish)|(no-bok)|(no-nyn)|(zh-guoyu)|' +
    '(zh-hakka)|(zh-min)|(zh-min-nan)|(zh-xiang))';

/*
  = irregular           ; non-redundant tags registered
  / regular             ; during the RFC 3066 era

 */
const grandfathered = `(${irregular}|${regular})`;

/*
  RFC 5646 defines delimitation of subtags via a hyphen:

      "Subtag" refers to a specific section of a tag, delimited by a
      hyphen, such as the subtags 'zh', 'Hant', and 'CN' in the tag "zh-
      Hant-CN".  Examples of subtags in this document are enclosed in
      single quotes ('Hant')

  However, we need to add "_" to maintain the existing behaviour.
 */
const delimiter = '(-|_)';

/*
  = language
    ["-" script]
    ["-" region]
    *("-" variant)
    *("-" extension)
    ["-" privateuse]
 */
const langtag = `${language}(${delimiter}${script})?(${delimiter}${region})?(${delimiter}${variant})*(${delimiter}${extension})*(${delimiter}${privateuse})?`;

/*
  Regex implementation based on BCP RFC 5646
  Tags for Identifying Languages
  https://www.rfc-editor.org/rfc/rfc5646.html
 */
const languageTagRegex = new RegExp(`(^${privateuse}$)|(^${grandfathered}$)|(^${langtag}$)`);

exports.isLocale = (str) => {
  assertString(str);
  return languageTagRegex.test(str);
}

const macAddress48 = /^(?:[0-9a-fA-F]{2}([-:\s]))([0-9a-fA-F]{2}\1){4}([0-9a-fA-F]{2})$/;
const macAddress48NoSeparators = /^([0-9a-fA-F]){12}$/;
const macAddress48WithDots = /^([0-9a-fA-F]{4}\.){2}([0-9a-fA-F]{4})$/;
const macAddress64 = /^(?:[0-9a-fA-F]{2}([-:\s]))([0-9a-fA-F]{2}\1){6}([0-9a-fA-F]{2})$/;
const macAddress64NoSeparators = /^([0-9a-fA-F]){16}$/;
const macAddress64WithDots = /^([0-9a-fA-F]{4}\.){3}([0-9a-fA-F]{4})$/;


/**
 * Regular Expression to match
 * semantic versioning (SemVer)
 * built from multi-line, multi-parts regexp
 * Reference: https://semver.org/
 */
const semanticVersioningRegex = multilineRegexp([
  '^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)',
  '(?:-((?:0|[1-9]\\d*|\\d*[a-z-][0-9a-z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-z-][0-9a-z-]*))*))',
  '?(?:\\+([0-9a-z-]+(?:\\.[0-9a-z-]+)*))?$',
], 'i');


const upperCaseRegex = /^[A-Z]$/;
const lowerCaseRegex = /^[a-z]$/;
const numberRegex = /^[0-9]$/;
const symbolRegex = /^[-#!$@£%^&*()_+|~=`{}\[\]:";'<>?,.\/\\ ]$/;

const defaultPasswordOptions = {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
  returnScore: false,
  pointsPerUnique: 1,
  pointsPerRepeat: 0.5,
  pointsForContainingLower: 10,
  pointsForContainingUpper: 10,
  pointsForContainingNumber: 10,
  pointsForContainingSymbol: 10,
};

/* Counts number of occurrences of each char in a string
 * could be moved to util/ ?
*/
function countChars(str) {
  let result = {};
  Array.from(str).forEach((char) => {
    let curVal = result[char];
    if (curVal) {
      result[char] += 1;
    } else {
      result[char] = 1;
    }
  });
  return result;
}

/* Return information about a password */
function analyzePassword(password) {
  let charMap = countChars(password);
  let analysis = {
    length: password.length,
    uniqueChars: Object.keys(charMap).length,
    uppercaseCount: 0,
    lowercaseCount: 0,
    numberCount: 0,
    symbolCount: 0,
  };
  Object.keys(charMap).forEach((char) => {
    /* istanbul ignore else */
    if (upperCaseRegex.test(char)) {
      analysis.uppercaseCount += charMap[char];
    } else if (lowerCaseRegex.test(char)) {
      analysis.lowercaseCount += charMap[char];
    } else if (numberRegex.test(char)) {
      analysis.numberCount += charMap[char];
    } else if (symbolRegex.test(char)) {
      analysis.symbolCount += charMap[char];
    }
  });
  return analysis;
}

function scorePassword(analysis, scoringOptions) {
  let points = 0;
  points += analysis.uniqueChars * scoringOptions.pointsPerUnique;
  points += (analysis.length - analysis.uniqueChars) * scoringOptions.pointsPerRepeat;
  if (analysis.lowercaseCount > 0) {
    points += scoringOptions.pointsForContainingLower;
  }
  if (analysis.uppercaseCount > 0) {
    points += scoringOptions.pointsForContainingUpper;
  }
  if (analysis.numberCount > 0) {
    points += scoringOptions.pointsForContainingNumber;
  }
  if (analysis.symbolCount > 0) {
    points += scoringOptions.pointsForContainingSymbol;
  }
  return points;
}

exports.isStrongPassword = (str, options = null)  =>{
  assertString(str);
  const analysis = analyzePassword(str);
  options = merge(options || {}, defaultPasswordOptions);
  if (options.returnScore) {
    return scorePassword(analysis, options);
  }
  return analysis.length >= options.minLength
        && analysis.lowercaseCount >= options.minLowercase
        && analysis.uppercaseCount >= options.minUppercase
        && analysis.numberCount >= options.minNumbers
        && analysis.symbolCount >= options.minSymbols;
}

const surrogatePair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/;

exports.isSurrogatePair = (str) => {
  assertString(str);
  return surrogatePair.test(str);
}


exports.isSlug = (str) => {
  assertString(str);
  return (REGEX.charsetRegex.test(str));
}


exports.isSemVer = (str)  =>{
  assertString(str);

  return semanticVersioningRegex.test(str);
}


exports.isMACAddress = (str, options) => {
  assertString(str);
  if (options?.eui) {
    options.eui = String(options.eui);
  }
  /**
   * @deprecated `no_colons` TODO: remove it in the next major
  */
  if (options?.no_colons || options?.no_separators) {
    if (options.eui === '48') {
      return macAddress48NoSeparators.test(str);
    }
    if (options.eui === '64') {
      return macAddress64NoSeparators.test(str);
    }
    return macAddress48NoSeparators.test(str) || macAddress64NoSeparators.test(str);
  }
  if (options?.eui === '48') {
    return macAddress48.test(str) || macAddress48WithDots.test(str);
  }
  if (options?.eui === '64') {
    return macAddress64.test(str) || macAddress64WithDots.test(str);
  }
  return exports.isMACAddress(str, { eui: '48' }) || exports.isMACAddress(str, { eui: '64' });
}




exports.postalCodeLocales = Object.keys(CONSTANTS.patterns);



exports.isRgbColor = (str, options) => {
  assertString(str);
  // default options to true for percent and false for spaces
  let allowSpaces = false;
  let includePercentValues = true;
  if (typeof options !== 'object') {
    if (arguments.length >= 2) {
      includePercentValues = arguments[1];
    }
  } else {
    allowSpaces = options.allowSpaces !== undefined ? options.allowSpaces : allowSpaces;
    includePercentValues = options.includePercentValues !== undefined ?
      options.includePercentValues : includePercentValues;
  }

  if (allowSpaces) {
    // make sure it starts with continous rgba? without spaces before stripping
    if (!REGEX.startsWithRgb.test(str)) {
      return false;
    }
    // strip all whitespace
    str = str.replace(/\s/g, '');
  }

  if (!includePercentValues) {
    return REGEX.rgbColor.test(str) || REGEX.rgbaColor.test(str);
  }

  return rgbColor.test(str) ||
    REGEX.rgbaColor.test(str) ||
    REGEX.rgbColorPercent.test(str) ||
    REGEX.rgbaColorPercent.test(str);
}

exports.isRFC3339 = (str) => {
  assertString(str);
  return CONSTANTS.rfc3339.test(str);
}

exports.isPostalCode = (str, locale)  => {
  assertString(str);
  if (locale in CONSTANTS.patterns) {
    return CONSTANTS.patterns[locale].test(str);
  } else if (locale === 'any') {
    for (const key in CONSTANTS.patterns) {
      // https://github.com/gotwarlost/istanbul/blob/master/ignoring-code-for-coverage.md#ignoring-code-for-coverage-purposes
      // istanbul ignore else
      if (CONSTANTS.patterns.hasOwnProperty(key)) {
        const pattern = CONSTANTS.patterns[key];
        if (pattern.test(str)) {
          return true;
        }
      }
    }
    return false;
  }
  throw new Error(`Invalid locale '${locale}'`);
}



exports.isPort = (str)  => {
  return exports.isInt(str, { allow_leading_zeroes: false, min: 0, max: 65535 });
}

 

exports.passportlocales = Object.keys(CONSTANTS.passportRegexByCountryCode);

/**
 * Check if str is a valid passport number
 * relative to provided ISO Country Code.
 *
 * @param {string} str
 * @param {string} countryCode
 * @return {boolean}
 */
exports.isPassportNumber = (str, countryCode) => {
  assertString(str);
  /** Remove All Whitespaces, Convert to UPPERCASE */
  const normalizedStr = str.replace(/\s/g, '').toUpperCase();

  return (countryCode.toUpperCase() in CONSTANTS.passportRegexByCountryCode) &&
    CONSTANTS.passportRegexByCountryCode[countryCode].test(normalizedStr);
}


exports.isHexadecimal = (str) => {
  assertString(str);
  return REGEX.hexadecimal.test(str);
}

exports.isOctal = (str) =>  {
  assertString(str);
  return REGEX.octal.test(str);
}

exports.isNumeric = (str, options) => {
  assertString(str);
  if (options && options.no_symbols) {
    return REGEX.numericNoSymbols.test(str);
  }
  return (new RegExp(`^[+-]?([0-9]*[${(options || {}).locale ? CONSTANTS.decimal[options.locale] : '.'}])?[0-9]+$`)).test(str);
}



exports.isMultibyte = (str) => {
  assertString(str);
  return REGEX.multibyte.test(str);
}


exports.isMongoId = (str)  => {
  assertString(str);
  return exports.isHexadecimal(str) && str.length === 24;
}


exports.isMobilePhone = (str, locale, options)  => {
  assertString(str);
  if (options && options.strictMode && !str.startsWith('+')) {
    return false;
  }
  if (Array.isArray(locale)) {
    return locale.some((key) => {
      // https://github.com/gotwarlost/istanbul/blob/master/ignoring-code-for-coverage.md#ignoring-code-for-coverage-purposes
      // istanbul ignore else
      if (CONSTANTS.phones.hasOwnProperty(key)) {
        const phone = CONSTANTS.phones[key];
        if (phone.test(str)) {
          return true;
        }
      }
      return false;
    });
  } else if (locale in CONSTANTS.phones) {
    return CONSTANTS.phones[locale].test(str);
    // alias falsey locale as 'any'
  } else if (!locale || locale === 'any') {
    for (const key in CONSTANTS.phones) {
      // istanbul ignore else
      if (CONSTANTS.phones.hasOwnProperty(key)) {
        const phone = CONSTANTS.phones[key];
        if (phone.test(str)) {
          return true;
        }
      }
    }
    return false;
  }
  throw new Error(`Invalid locale '${locale}'`);
}

exports.mobilePhonelocales = Object.keys(CONSTANTS.phones);

exports.isMimeType = (str)  => {
  assertString(str);
  return REGEX.mimeTypeSimple.test(str) || REGEX.mimeTypeText.test(str) || REGEX.mimeTypeMultipart.test(str);
}



exports.isMD5 = (str) => {
  assertString(str);
  return REGEX.md5.test(str);
}



exports.isMailtoURI = (url, options)  => {
  assertString(url);

  if (url.indexOf('mailto:') !== 0) {
    return false;
  }

  const [to, queryString = ''] = url.replace('mailto:', '').split('?');

  if (!to && !queryString) {
    return true;
  }

  const query = parseMailtoQueryString(queryString);

  if (!query) {
    return false;
  }

  return `${to},${query.cc},${query.bcc}`
    .split(',')
    .every((email) => {
      email = exports.trim(email, ' ');

      if (email) {
        return exports.isEmail(email, options);
      }

      return true;
    });
}


exports.trim = (str, chars) =>  {
  return exports.rtrim(exports.ltrim(str, chars), chars);
}

exports.rtrim = (str, chars) =>  {
  assertString(str);
  if (chars) {
    // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#Escaping
    const pattern = new RegExp(`[${chars.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}]+$`, 'g');
    return str.replace(pattern, '');
  }
  // Use a faster and more safe than regex trim method https://blog.stevenlevithan.com/archives/faster-trim-javascript
  let strIndex = str.length - 1;
  while (/\s/.test(str.charAt(strIndex))) {
    strIndex -= 1;
  }

  return str.slice(0, strIndex + 1);
}


exports.ltrim = (str, chars)  => {
  assertString(str);
  // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#Escaping
  const pattern = chars ? new RegExp(`^[${chars.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}]+`, 'g') : /^\s+/g;
  return str.replace(pattern, '');
}



exports.isMagnetURI = (url)  => {
  assertString(url);

  if (url.indexOf('magnet:?') !== 0) {
    return false;
  }

  return REGEX.magnetURIComponent.test(url);
}


exports.isLowercase = (str) => {
  assertString(str);
  return str === str.toLowerCase();
}

exports.isLicensePlate = (str, locale)  => {
  assertString(str);
  if (locale in CONSTANTS.validators) {
    return CONSTANTS.validators[locale](str);
  } else if (locale === 'any') {
    for (const key in CONSTANTS.validators) {
      /* eslint guard-for-in: 0 */
      const validator = CONSTANTS.validators[key];
      if (validator(str)) {
        return true;
      }
    }
    return false;
  }
  throw new Error(`Invalid locale '${locale}'`);
}



exports.isLength = (str, options)  => {
  assertString(str);
  let min;
  let max;

  if (typeof (options) === 'object') {
    min = options.min || 0;
    max = options.max;
  } else { // backwards compatibility: isLength(str, min [, max])
    min = arguments[1] || 0;
    max = arguments[2];
  }

  const presentationSequences = str.match(/(\uFE0F|\uFE0E)/g) || [];
  const surrogatePairs = str.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || [];
  const len = str.length - presentationSequences.length - surrogatePairs.length;
  const isInsideRange = len >= min && (typeof max === 'undefined' || len <= max);

  if (isInsideRange && Array.isArray(options?.discreteLengths)) {
    return options.discreteLengths.some(discreteLen => discreteLen === len);
  }

  return isInsideRange;
}


exports.isLatLong = (str, options) =>  {
  assertString(str);
  options = merge(options, defaultLatLongOptions);

  if (!stringIncludes(str, ',')) return false;
  const pair = str.split(',');
  if ((pair[0].startsWith('(') && !pair[1].endsWith(')'))
    || (pair[1].endsWith(')') && !pair[0].startsWith('('))) return false;

  if (options.checkDMS) {
    return REGEX.latDMS.test(pair[0]) && REGEX.longDMS.test(pair[1]);
  }
  return REGEX.lat.test(pair[0]) && REGEX.long.test(pair[1]);
}


exports.isJWT  = (str)  => {
  assertString(str);

  const dotSplit = str.split('.');
  const len = dotSplit.length;

  if (len !== 3) {
    return false;
  }

  return dotSplit.reduce((acc, currElem) => acc && exports.isBase64(currElem, { urlSafe: true }), true);
}


exports.isJSON = (str, options)=> {
  assertString(str);
  try {
    options = merge(options, default_json_options);
    let primitives = [];
    if (options.allow_primitives) {
      primitives = [null, false, true];
    }

    const obj = JSON.parse(str);
    return arrayIncludes(primitives, obj) || (!!obj && typeof obj === 'object');
  } catch (e) { /* ignore */ }
  return false;
}



exports.isISSN = (str, options = {})  => {
  assertString(str);
  let testIssn = REGEX.issn;
  testIssn = options.require_hyphen ? testIssn.replace('?', '') : testIssn;
  testIssn = options.case_sensitive ? new RegExp(testIssn) : new RegExp(testIssn, 'i');
  if (!testIssn.test(str)) {
    return false;
  }
  const digits = str.replace('-', '').toUpperCase();
  let checksum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits[i];
    checksum += (digit === 'X' ? 10 : +digit) * (8 - i);
  }
  return checksum % 11 === 0;
}


exports.isISRC = (str)  => {
  assertString(str);
  return REGEX.isrc.test(str);
}


exports.isISO31661Numeric = (str)  => {
  assertString(str);
  return CONSTANTS.validISO31661NumericCountriesCodes.has(str);
}


exports.escape = (str) => {
  assertString(str);
  return (str.replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\//g, '&#x2F;')
    .replace(/\\/g, '&#x5C;')
    .replace(/`/g, '&#96;'));
}


exports.equals = (str, comparison) => {
  assertString(str);
  return str === comparison;
}

exports.contains  = (str, elem, options)  => {
  assertString(str);
  options = merge(options, defaultContainsOptions);

  if (options.ignoreCase) {
    return str.toLowerCase().split(toString(elem).toLowerCase()).length > options.minOccurrences;
  }

  return str.split(toString(elem)).length > options.minOccurrences;
}


exports.blacklist = (str, chars) => {
  assertString(str);
  return str.replace(new RegExp(`[${chars}]+`, 'g'), '');
}

exports.alphanumericLocals = require("./is-alpha-numeric").locales;
exports.floatLocals = require("./is-float").locales;
exports.alphaLocals = require("./is-alpha").locales;
exports.isIBANLocales = Object.keys(ibanRegexThroughCountryCode);

exports.scriptCodes = CONSTANTS.ISO15924Codes;

exports.currencyCodes = CONSTANTS.ISO4217CurrencyCodes;


exports.isISO31661Alpha3 = (str) => {
    assertString(str);
    return CONSTANTS.ISO31661Alpha3CountriesCodes.has(str.toUpperCase());
};

exports.isArray = (arr = []) => Array.isArray(arr);
exports.isObject = (obj = {}) => Object.prototype.toString.call(obj) === "[object Object]";
exports.isString = (str = "") => typeof str === "string";
exports.isFunction = (fn = () => {}) => typeof fn === "function";

exports.isISO15924 = (str) => {
    assertString(str);
    return CONSTANTS.ISO15924Codes.has(str);
};

exports.isISO8601 = (str, options = {}) => {
    assertString(str);
    const check = options.strictSeparator ? REGEX.iso8601StrictSeparator.test(str) : REGEX.iso8601.test(str);
    if (check && options.strict) return isValidDate(str);
    return check;
};

exports.isISO6391 = (str) => {
    assertString(str);
    return CONSTANTS.isISO6391Set.has(str);
};

exports.isISO6346 = (str) => {
    assertString(str);

    str = str.toUpperCase();

    if (!REGEX.isISO6346Str.test(str)) return false;

    if (str.length === 11) {
        let sum = 0;
        for (let i = 0; i < str.length - 1; i++) {
            if (!REGEX.isDigit.test(str[i])) {
                let convertedCode;
                const letterCode = str.charCodeAt(i) - 55;
                if (letterCode < 11) convertedCode = letterCode;
                else if (letterCode >= 11 && letterCode <= 20) convertedCode = 12 + (letterCode % 11);
                else if (letterCode >= 21 && letterCode <= 30) convertedCode = 23 + (letterCode % 21);
                else convertedCode = 34 + (letterCode % 31);
                sum += convertedCode * 2 ** i;
            } else sum += str[i] * 2 ** i;
        }

        let checkSumDigit = sum % 11;
        if (checkSumDigit === 10) checkSumDigit = 0;
        return Number(str[str.length - 1]) === checkSumDigit;
    }

    return true;
};

exports.isForeightContainerID = (str) => {
    assertString(str);

    str = str.toUpperCase();

    if (!REGEX.isISO6346Str.test(str)) return false;

    if (str.length === 11) {
        let sum = 0;
        for (let i = 0; i < str.length - 1; i++) {
            if (!REGEX.isDigit.test(str[i])) {
                let convertedCode;
                const letterCode = str.charCodeAt(i) - 55;
                if (letterCode < 11) convertedCode = letterCode;
                else if (letterCode >= 11 && letterCode <= 20) convertedCode = 12 + (letterCode % 11);
                else if (letterCode >= 21 && letterCode <= 30) convertedCode = 23 + (letterCode % 21);
                else convertedCode = 34 + (letterCode % 31);
                sum += convertedCode * 2 ** i;
            } else sum += str[i] * 2 ** i;
        }

        let checkSumDigit = sum % 11;
        if (checkSumDigit === 10) checkSumDigit = 0;
        return Number(str[str.length - 1]) === checkSumDigit;
    }

    return true;
};

exports.isISO4217 = (str) => {
    assertString(str);
    return CONSTANTS.ISO4217CurrencyCodes.has(str.toUpperCase());
};

exports.isISIN = (str) => {
    assertString(str);
    if (!REGEX.isin.test(str)) {
        return false;
    }

    let double = true;
    let sum = 0;
    // convert values
    for (let i = str.length - 2; i >= 0; i--) {
        if (str[i] >= "A" && str[i] <= "Z") {
            const value = str[i].charCodeAt(0) - 55;
            const lo = value % 10;
            const hi = Math.trunc(value / 10);
            // letters have two digits, so handle the low order
            // and high order digits separately.
            for (const digit of [lo, hi]) {
                if (double) {
                    if (digit >= 5) {
                        sum += 1 + (digit - 5) * 2;
                    } else {
                        sum += digit * 2;
                    }
                } else {
                    sum += digit;
                }
                double = !double;
            }
        } else {
            const digit = str[i].charCodeAt(0) - "0".charCodeAt(0);
            if (double) {
                if (digit >= 5) {
                    sum += 1 + (digit - 5) * 2;
                } else {
                    sum += digit * 2;
                }
            } else {
                sum += digit;
            }
            double = !double;
        }
    }

    const check = Math.trunc((sum + 9) / 10) * 10 - sum;

    return +str[str.length - 1] === check;
};

exports.isIMEI = (str, options) => {
    assertString(str);
    options = options || {};

    // default regex for checking imei is the one without hyphens

    let imeiRegex = REGEX.imeiRegexWithoutHyphens;

    if (options.allow_hyphens) {
        imeiRegex = REGEX.imeiRegexWithHyphens;
    }

    if (!imeiRegex.test(str)) {
        return false;
    }

    str = str.replace(/-/g, "");

    let sum = 0,
        mul = 2,
        l = 14;

    for (let i = 0; i < l; i++) {
        const digit = str.substring(l - i - 1, l - i);
        const tp = parseInt(digit, 10) * mul;
        if (tp >= 10) {
            sum += (tp % 10) + 1;
        } else {
            sum += tp;
        }
        if (mul === 1) {
            mul += 1;
        } else {
            mul -= 1;
        }
    }
    const chk = (10 - (sum % 10)) % 10;
    if (chk !== parseInt(str.substring(14, 15), 10)) {
        return false;
    }
    return true;
};

exports.isISBN = (isbn, options) => {
    assertString(isbn);

    // For backwards compatibility:
    // isISBN(str [, version]), i.e. `options` could be used as argument for the legacy `version`
    const version = String(options?.version || options);

    if (!(options?.version || options)) {
        return exports.isISBN(isbn, { version: 10 }) || exports.isISBN(isbn, { version: 13 });
    }

    const sanitizedIsbn = isbn.replace(/[\s-]+/g, "");

    let checksum = 0;

    if (version === "10") {
        if (!REGEX.possibleIsbn10.test(sanitizedIsbn)) {
            return false;
        }

        for (let i = 0; i < version - 1; i++) {
            checksum += (i + 1) * sanitizedIsbn.charAt(i);
        }

        if (sanitizedIsbn.charAt(9) === "X") {
            checksum += 10 * 10;
        } else {
            checksum += 10 * sanitizedIsbn.charAt(9);
        }

        if (checksum % 11 === 0) {
            return true;
        }
    } else if (version === "13") {
        if (!REGEX.possibleIsbn13.test(sanitizedIsbn)) {
            return false;
        }

        for (let i = 0; i < 12; i++) {
            checksum += REGEX.factor[i % 2] * sanitizedIsbn.charAt(i);
        }

        if (sanitizedIsbn.charAt(12) - ((10 - (checksum % 10)) % 10) === 0) {
            return true;
        }
    }

    return false;
};

exports.isIPRange = (str, version = "") => {
    assertString(str);
    const parts = str.split("/");

    // parts[0] -> ip, parts[1] -> subnet
    if (parts.length !== 2) {
        return false;
    }

    if (!REGEX.subnetMaybe.test(parts[1])) {
        return false;
    }

    // Disallow preceding 0 i.e. 01, 02, ...
    if (parts[1].length > 1 && parts[1].startsWith("0")) {
        return false;
    }

    const isValidIP = exports.isIP(parts[0], version);
    if (!isValidIP) {
        return false;
    }

    // Define valid subnet according to IP's version
    let expectedSubnet = null;
    switch (String(version)) {
        case "4":
            expectedSubnet = REGEX.v4Subnet;
            break;

        case "6":
            expectedSubnet = REGEX.v6Subnet;
            break;

        default:
            expectedSubnet = exports.isIP(parts[0], "6") ? REGEX.v6Subnet : REGEX.v4Subnet;
    }

    return parts[1] <= expectedSubnet && parts[1] >= 0;
};

exports.isIn = (str, options) => {
    assertString(str);
    let i;
    if (Object.prototype.toString.call(options) === "[object Array]") {
        const array = [];
        for (i in options) {
            // https://github.com/gotwarlost/istanbul/blob/master/ignoring-code-for-coverage.md#ignoring-code-for-coverage-purposes
            // istanbul ignore else
            if ({}.hasOwnProperty.call(options, i)) {
                array[i] = toString(options[i]);
            }
        }
        return array.indexOf(str) >= 0;
    } else if (typeof options === "object") {
        return options.hasOwnProperty(str);
    } else if (options && typeof options.indexOf === "function") {
        return options.indexOf(str) >= 0;
    }
    return false;
};

exports.isInt = (str, options) => {
    assertString(str);
    options = options || {};

    // Get the regex to use for testing, based on whether
    // leading zeroes are allowed or not.
    const regex = options.allow_leading_zeroes === false ? REGEX.int : REGEX.intLeadingZeroes;

    // Check min/max/lt/gt
    let minCheckPassed = !options.hasOwnProperty("min") || isNullOrUndefined(options.min) || str >= options.min;
    let maxCheckPassed = !options.hasOwnProperty("max") || isNullOrUndefined(options.max) || str <= options.max;
    let ltCheckPassed = !options.hasOwnProperty("lt") || isNullOrUndefined(options.lt) || str < options.lt;
    let gtCheckPassed = !options.hasOwnProperty("gt") || isNullOrUndefined(options.gt) || str > options.gt;

    return regex.test(str) && minCheckPassed && maxCheckPassed && ltCheckPassed && gtCheckPassed;
};

exports.isIdentityCard = (str, locale) => {
    assertString(str);
    if (locale in CONSTANTS.iDentityCardValidators) {
        return CONSTANTS.iDentityCardValidators[locale](str);
    } else if (locale === "any") {
        for (const key in CONSTANTS.iDentityCardValidators) {
            // https://github.com/gotwarlost/istanbul/blob/master/ignoring-code-for-coverage.md#ignoring-code-for-coverage-purposes
            // istanbul ignore else
            if (CONSTANTS.iDentityCardValidators.hasOwnProperty(key)) {
                const validator = CONSTANTS.iDentityCardValidators[key];
                if (validator(str)) {
                    return true;
                }
            }
        }
        return false;
    }
    throw new Error(`Invalid locale '${locale}'`);
};

exports.isIBAN = (str, options = {}) => {
    assertString(str);

    return hasValidIbanFormat(str, options) && hasValidIbanChecksum(str);
};

exports.isHSL = (str) => {
    assertString(str);

    // Strip duplicate spaces before calling the validation regex (See  #1598 for more info)
    const strippedStr = str.replace(/\s+/g, " ").replace(/\s?(hsla?\(|\)|,)\s?/gi, "$1");

    if (strippedStr.indexOf(",") !== -1) {
        return REGEX.hslComma.test(strippedStr);
    }

    return REGEX.hslSpace.test(strippedStr);
};

exports.isHexColor = (str) => {
    assertString(str);
    return REGEX.hexcolor.test(str);
};

exports.isHexadecimal = (str) => {
    assertString(str);
    return REGEX.hexadecimal.test(str);
};

exports.isHash = (str, algorithm) => {
    assertString(str);
    const hash = new RegExp(`^[a-fA-F0-9]{${CONSTANTS.hashLengths[algorithm]}}$`);
    return hash.test(str);
};

exports.isHalfWidth = (str) => {
    assertString(str);
    return REGEX.halfWidth.test(str);
};

exports.isFullWidth = (str) => {
    assertString(str);
    return REGEX.fullWidth.test(str);
};

exports.isEthereumAddress = (str) => {
    assertString(str);
    return REGEX.eth.test(str);
};

exports.isEmpty = (str, options) => {
    assertString(str);
    options = merge(options, default_is_empty_options);

    return (options.ignore_whitespace ? str.trim().length : str.length) === 0;
};

exports.isByteLength = (str, options) => {
    assertString(str);
    let min;
    let max;
    if (typeof options === "object") {
        min = options.min || 0;
        max = options.max;
    } else {
        // backwards compatibility: isByteLength(str, min [, max])
        min = arguments[1];
        max = arguments[2];
    }
    const len = encodeURI(str).split(/%..|./).length - 1;
    return len >= min && (typeof max === "undefined" || len <= max);
};

exports.isFQDN = (str, options) => {
    assertString(str);
    options = merge(options, CONSTANTS.defaultFQDNOptions);

    /* Remove the optional trailing dot before checking validity */
    if (options.allow_trailing_dot && str[str.length - 1] === ".") {
        str = str.substring(0, str.length - 1);
    }

    /* Remove the optional wildcard before checking validity */
    if (options.allow_wildcard === true && str.indexOf("*.") === 0) {
        str = str.substring(2);
    }

    const parts = str.split(".");
    const tld = parts[parts.length - 1];

    if (options.require_tld) {
        // disallow fqdns without tld
        if (parts.length < 2) {
            return false;
        }

        if (!options.allow_numeric_tld && !/^([a-z\u00A1-\u00A8\u00AA-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]{2,}|xn[a-z0-9-]{2,})$/i.test(tld)) {
            return false;
        }

        // disallow spaces
        if (/\s/.test(tld)) {
            return false;
        }
    }

    // reject numeric TLDs
    if (!options.allow_numeric_tld && /^\d+$/.test(tld)) {
        return false;
    }

    return parts.every((part) => {
        if (part.length > 63 && !options.ignore_max_length) {
            return false;
        }

        if (!/^[a-z_\u00a1-\uffff0-9-]+$/i.test(part)) {
            return false;
        }

        // disallow full-width chars
        if (/[\uff01-\uff5e]/.test(part)) {
            return false;
        }

        // disallow parts starting or ending with hyphen
        if (/^-|-$/.test(part)) {
            return false;
        }

        if (!options.allow_underscores && /_/.test(part)) {
            return false;
        }

        return true;
    });
};

exports.isIP = (ipAddress, options = {}) => {
    assertString(ipAddress);

    // accessing 'arguments' for backwards compatibility: isIP(ipAddress [, version])
    // eslint-disable-next-line prefer-rest-params
    const version = (typeof options === "object" ? options.version : arguments[1]) || "";

    if (!version) {
        return isIP(ipAddress, { version: 4 }) || isIP(ipAddress, { version: 6 });
    }

    if (version.toString() === "4") {
        return REGEX.IPv4AddressRegExp.test(ipAddress);
    }

    if (version.toString() === "6") {
        return REGEX.IPv6AddressRegExp.test(ipAddress);
    }

    return false;
};

exports.isEmail = (str, options) => {
    assertString(str);
    options = merge(options, CONSTANTS.defaultEmailOptions);

    if (options.require_display_name || options.allow_display_name) {
        const display_email = str.match(REGEX.splitNameAddress);
        if (display_email) {
            let display_name = display_email[1];

            // Remove display name and angle brackets to get email address
            // Can be done in the regex but will introduce a ReDOS (See  #1597 for more info)
            str = str.replace(display_name, "").replace(/(^<|>$)/g, "");

            // sometimes need to trim the last space to get the display name
            // because there may be a space between display name and email address
            // eg. myname <address@gmail.com>
            // the display name is `myname` instead of `myname `, so need to trim the last space
            if (display_name.endsWith(" ")) {
                display_name = display_name.slice(0, -1);
            }

            if (!validateDisplayName(display_name)) {
                return false;
            }
        } else if (options.require_display_name) {
            return false;
        }
    }
    if (!options.ignore_max_length && str.length > REGEX.defaultMaxEmailLength) {
        return false;
    }

    const parts = str.split("@");
    const domain = parts.pop();
    const lower_domain = domain.toLowerCase();

    if (options.host_blacklist.length > 0 && checkHost(lower_domain, options.host_blacklist)) {
        return false;
    }

    if (options.host_whitelist.length > 0 && !checkHost(lower_domain, options.host_whitelist)) {
        return false;
    }

    let user = parts.join("@");

    if (options.domain_specific_validation && (lower_domain === "gmail.com" || lower_domain === "googlemail.com")) {
        /*
    Previously we removed dots for gmail addresses before validating.
    This was removed because it allows `multiple..dots@gmail.com`
    to be reported as valid, but it is not.
    Gmail only normalizes single dots, removing them from here is pointless,
    should be done in normalizeEmail
    */
        user = user.toLowerCase();

        // Removing sub-address from username before gmail validation
        const username = user.split("+")[0];

        // Dots are not included in gmail length restriction
        if (!exports.isByteLength(username.replace(/\./g, ""), { min: 6, max: 30 })) {
            return false;
        }

        const user_parts = username.split(".");
        for (let i = 0; i < user_parts.length; i++) {
            if (!REGEX.gmailUserPart.test(user_parts[i])) {
                return false;
            }
        }
    }

    if (options.ignore_max_length === false && (!exports.isByteLength(user, { max: 64 }) || !exports.isByteLength(domain, { max: 254 }))) {
        return false;
    }

    if (
        !exports.isFQDN(domain, {
            require_tld: options.require_tld,
            ignore_max_length: options.ignore_max_length,
            allow_underscores: options.allow_underscores,
        })
    ) {
        if (!options.allow_ip_domain) {
            return false;
        }

        if (!exports.isIP(domain)) {
            if (!domain.startsWith("[") || !domain.endsWith("]")) {
                return false;
            }

            let noBracketdomain = domain.slice(1, -1);

            if (noBracketdomain.length === 0 || !isIP(noBracketdomain)) {
                return false;
            }
        }
    }

    if (options.blacklisted_chars) {
        if (user.search(new RegExp(`[${options.blacklisted_chars}]+`, "g")) !== -1) return false;
    }

    if (user[0] === '"' && user[user.length - 1] === '"') {
        user = user.slice(1, user.length - 1);
        return options.allow_utf8_local_part ? REGEX.quotedEmailUserUtf8.test(user) : REGEX.quotedEmailUser.test(user);
    }

    const pattern = options.allow_utf8_local_part ? REGEX.emailUserUtf8Part : REGEX.emailUserPart;

    const user_parts = user.split(".");
    for (let i = 0; i < user_parts.length; i++) {
        if (!pattern.test(user_parts[i])) {
            return false;
        }
    }

    return true;
};

/**
 * Check if string is valid EAN:
 * Matches EAN-8/EAN-13/EAN-14 regex
 * Has valid check digit.
 *
 * @param {string} str
 * @return {boolean}
 */
exports.isEAN = (str) => {
    assertString(str);
    const actualCheckDigit = Number(str.slice(-1));

    return REGEX.validEanRegex.test(str) && actualCheckDigit === calculateCheckDigit(str);
};

exports.isAlphanumeric = (_str, locale = "en-US", options = {}) => require("./is-alpha-numeric").isAlphanumeric(_str, locale, options);

exports.isAlpha = (_str, locale = "en-US", options = {}) => require("./is-alpha").isAlpha(_str, locale, options);

exports.isFloat = (str, options) => require("./is-float").isFloat(str, options);

exports.toFloat = (str) => {
    if (!exports.isFloat(str)) return NaN;

    return parseFloat(str);
};

exports.isDivisibleBy = (str, num) => {
    assertString(str);
    return exports.toFloat(str) % parseInt(num, 10) === 0;
};

exports.isDecimal = (str, options) => {
    assertString(str);
    options = merge(options, default_decimal_options);
    if (options.locale in CONSTANTS.decimal) {
        return !arrayIncludes(blacklist, str.replace(/ /g, "")) && decimalRegExp(options).test(str);
    }
    throw new Error(`Invalid locale '${options.locale}'`);
};

exports.isDate = (input, options) => {
    if (typeof options === "string") {
        // Allow backward compatibility for old format isDate(input [, format])
        options = merge({ format: options }, default_date_options);
    } else {
        options = merge(options, default_date_options);
    }
    if (typeof input === "string" && validDateFormat(options.format)) {
        if (options.strictMode && input.length !== options.format.length) return false;
        const formatDelimiter = options.delimiters.find((delimiter) => options.format.indexOf(delimiter) !== -1);
        const dateDelimiter = options.strictMode ? formatDelimiter : options.delimiters.find((delimiter) => input.indexOf(delimiter) !== -1);
        const dateAndFormat = zip(input.split(dateDelimiter), options.format.toLowerCase().split(formatDelimiter));
        const dateObj = {};

        for (const [dateWord, formatWord] of dateAndFormat) {
            if (!dateWord || !formatWord || dateWord.length !== formatWord.length) {
                return false;
            }

            dateObj[formatWord.charAt(0)] = dateWord;
        }

        let fullYear = dateObj.y;

        // Check if the year starts with a hyphen
        if (fullYear.startsWith("-")) {
            return false; // Hyphen before year is not allowed
        }

        if (dateObj.y.length === 2) {
            const parsedYear = parseInt(dateObj.y, 10);

            if (isNaN(parsedYear)) {
                return false;
            }

            const currentYearLastTwoDigits = new Date().getFullYear() % 100;

            if (parsedYear < currentYearLastTwoDigits) {
                fullYear = `20${dateObj.y}`;
            } else {
                fullYear = `19${dateObj.y}`;
            }
        }

        let month = dateObj.m;

        if (dateObj.m.length === 1) {
            month = `0${dateObj.m}`;
        }

        let day = dateObj.d;

        if (dateObj.d.length === 1) {
            day = `0${dateObj.d}`;
        }

        return new Date(`${fullYear}-${month}-${day}T00:00:00.000Z`).getUTCDate() === +dateObj.d;
    }

    if (!options.strictMode) {
        return Object.prototype.toString.call(input) === "[object Date]" && isFinite(input);
    }

    return false;
};

exports.isDataURI = (str) => {
    assertString(str);
    let data = str.split(",");
    if (data.length < 2) {
        return false;
    }
    const attributes = data.shift().trim().split(";");
    const schemeAndMediaType = attributes.shift();
    if (schemeAndMediaType.slice(0, 5) !== "data:") {
        return false;
    }
    const mediaType = schemeAndMediaType.slice(5);
    if (mediaType !== "" && !REGEX.validMediaType.test(mediaType)) {
        return false;
    }
    for (let i = 0; i < attributes.length; i++) {
        if (!(i === attributes.length - 1 && attributes[i].toLowerCase() === "base64") && !REGEX.validAttribute.test(attributes[i])) {
            return false;
        }
    }
    for (let i = 0; i < data.length; i++) {
        if (!REGEX.validData.test(data[i])) {
            return false;
        }
    }
    return true;
};

exports.isCurrency = (str, options) => {
    assertString(str);
    options = merge(options, CONSTANTS.defaultCrrencyOptions);
    return currencyRegex(options).test(str);
};

exports.isLuhnNumber = (str) => {
    assertString(str);
    const sanitized = str.replace(/[- ]+/g, "");
    let sum = 0;
    let digit;
    let tmpNum;
    let shouldDouble;
    for (let i = sanitized.length - 1; i >= 0; i--) {
        digit = sanitized.substring(i, i + 1);
        tmpNum = parseInt(digit, 10);
        if (shouldDouble) {
            tmpNum *= 2;
            if (tmpNum >= 10) {
                sum += (tmpNum % 10) + 1;
            } else {
                sum += tmpNum;
            }
        } else {
            sum += tmpNum;
        }
        shouldDouble = !shouldDouble;
    }
    return !!(sum % 10 === 0 ? sanitized : false);
};

exports.isCreditCard = (card, options = {}) => {
    assertString(card);
    const { provider } = options;
    const sanitized = card.replace(/[- ]+/g, "");
    if (provider && provider.toLowerCase() in cards) {
        // specific provider in the list
        if (!cards[provider.toLowerCase()].test(sanitized)) {
            return false;
        }
    } else if (provider && !(provider.toLowerCase() in cards)) {
        /* specific provider not in the list */
        throw new Error(`${provider} is not a valid credit card provider.`);
    } else if (!allCards.some((cardProvider) => cardProvider.test(sanitized))) {
        // no specific provider
        return false;
    }
    return exports.isLuhnValid(card);
};

exports.isByteLength = (str, options) => {
    assertString(str);
    let min;
    let max;
    if (typeof options === "object") {
        min = options.min || 0;
        max = options.max;
    } else {
        // backwards compatibility: isByteLength(str, min [, max])
        min = arguments[1];
        max = arguments[2];
    }
    const len = encodeURI(str).split(/%..|./).length - 1;
    return len >= min && (typeof max === "undefined" || len <= max);
};

exports.isBtcAddress = (str) => {
    assertString(str);
    return REGEX.bech32.test(str) || REGEX.base58.test(str);
};

exports.isBoolean = (str, options = defaultOptions) => {
    assertString(str);

    if (options.loose) {
        return arrayIncludes(looseBooleans, str.toLowerCase());
    }

    return arrayIncludes(strictBooleans, str);
};

exports.isISO31661Alpha2 = (str) => {
    assertString(str);
    return CONSTANTS.ISO31661Alpha2CountriesCodes.has(str.toUpperCase());
};

exports.isBIC = (str) => {
    assertString(str);

    // toUpperCase() should be removed when a new major version goes out that changes
    // the regex to [A-Z] (per the spec).
    const countryCode = str.slice(4, 6).toUpperCase();

    if (!CONSTANTS.ISO31661Alpha2CountriesCodes.has(countryCode) && countryCode !== "XK") {
        return false;
    }

    return REGEX.isBICReg.test(str);
};

exports.isBefore = (date, options) => {
    // For backwards compatibility:
    // isBefore(str [, date]), i.e. `options` could be used as argument for the legacy `date`
    const comparisonDate = (typeof options === "object" ? options.comparisonDate : options) || Date().toString();

    const comparison = exports.toDate(comparisonDate);
    const original = exports.toDate(date);

    return !!(original && comparison && original < comparison);
};

exports.isBase64 = (str, options) => {
    assertString(str);
    options = merge(options, { urlSafe: false, padding: !options?.urlSafe });

    if (str === "") return true;

    let regex;
    if (options.urlSafe) {
        regex = options.padding ? REGEX.base64UrlWithPadding : REGEX.base64UrlWithoutPadding;
    } else {
        regex = options.padding ? REGEX.base64WithPadding : REGEX.base64WithoutPadding;
    }

    return (!options.padding || str.length % 4 === 0) && regex.test(str);
};

exports.isBase58 = (str) => {
    assertString(str);
    if (REGEX.base58Reg.test(str)) {
        return true;
    }
    return false;
};

exports.isBase32 = (str, options) => {
    assertString(str);
    options = merge(options, defaultBase32Options);

    if (options.crockford) {
        return REGEX.crockfordBase32.test(str);
    }

    const len = str.length;
    if (len % 8 === 0 && base32.test(str)) {
        return true;
    }
    return false;
};

exports.isAscii = (str) => {
    assertString(str);
    return ascii.test(str);
};

exports.isAfter = (date, options) => {
    // For backwards compatibility:
    // isAfter(str [, date]), i.e. `options` could be used as argument for the legacy `date`
    const comparisonDate = (typeof options === "object" ? options.comparisonDate : options) || Date().toString();

    const comparison = exports.toDate(comparisonDate);
    const original = exports.toDate(date);

    return !!(original && comparison && original > comparison);
};

exports.isAbaRouting = (str) => {
    assertString(str);

    if (!isRoutingReg.test(str)) return false;

    let checkSumVal = 0;
    for (let i = 0; i < str.length; i++) {
        if (i % 3 === 0) checkSumVal += str[i] * 3;
        else if (i % 3 === 1) checkSumVal += str[i] * 7;
        else checkSumVal += str[i] * 1;
    }
    return checkSumVal % 10 === 0;
};




