# Rule Catalogue

The enterprise registry currently exposes **236** canonical rules. Aliases resolve to the same immutable rule definition and do not inflate this count. The catalogue includes core presence/type/constraint/relational/file/database/transform rules plus the complete existing RawNode primitive validator surface.

Rules are application-scoped. Use `manager.rules()` or `validator rules --json` for machine-readable metadata.

| Rule | Aliases | Phase | Kind | Async | Worker-safe | Default code |
|---|---|---:|---|:---:|:---:|---|
| `filled` | — | presence | validator | no | yes | `FILLED` |
| `present` | — | presence | validator | no | yes | `PRESENT` |
| `prohibited` | — | presence | validator | no | yes | `PROHIBITED` |
| `prohibitedIf` | — | presence | validator | no | yes | `PROHIBITED_IF` |
| `required` | — | presence | validator | no | yes | `REQUIRED` |
| `requiredIf` | — | presence | validator | no | yes | `REQUIRED_IF` |
| `requiredUnless` | — | presence | validator | no | yes | `REQUIRED_UNLESS` |
| `requiredWith` | — | presence | validator | no | yes | `REQUIRED_WITH` |
| `requiredWithout` | — | presence | validator | no | yes | `REQUIRED_WITHOUT` |
| `lowercase` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `ltrim` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `normalizeEmail` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `rtrim` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `toBoolean` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `toDate` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `toFloat` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `toInt` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `trim` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `uppercase` | — | normalize | normalizer | no | yes | `NORMALIZATION_FAILED` |
| `compliance` | — | constraint | validator | no | no | `COMPLIANCE_ERROR` |
| `contains` | — | constraint | validator | no | yes | `CONTAINS` |
| `custom` | — | constraint | validator | no | no | `CUSTOM_ERROR` |
| `distinct` | — | constraint | validator | no | yes | `NOT_DISTINCT` |
| `endsWith` | — | constraint | validator | no | yes | `ENDS_WITH` |
| `equals` | — | constraint | validator | no | yes | `INVALID_EQUALS` |
| `extension` | — | constraint | validator | no | yes | `INVALID_FILE_EXTENSION` |
| `file` | — | constraint | validator | no | yes | `INVALID_FILE` |
| `in` | — | constraint | validator | no | yes | `NOT_IN_ALLOWED_VALUES` |
| `isAbaRouting` | — | constraint | validator | no | yes | `INVALID_ABAROUTING` |
| `isAfter` | — | constraint | validator | no | yes | `INVALID_AFTER` |
| `isAlpha` | — | constraint | validator | no | yes | `INVALID_ALPHA` |
| `isAlphanumeric` | — | constraint | validator | no | yes | `INVALID_ALPHANUMERIC` |
| `isAmexExpirationDate` | — | constraint | validator | no | yes | `INVALID_AMEXEXPIRATIONDATE` |
| `isAmexNameOnCard` | — | constraint | validator | no | yes | `INVALID_AMEXNAMEONCARD` |
| `isAmexNumber` | — | constraint | validator | no | yes | `INVALID_AMEXNUMBER` |
| `isAmexSecurityCode` | — | constraint | validator | no | yes | `INVALID_AMEXSECURITYCODE` |
| `isArray` | — | constraint | validator | no | yes | `INVALID_ARRAY` |
| `isAscii` | — | constraint | validator | no | yes | `INVALID_ASCII` |
| `isBase32` | — | constraint | validator | no | yes | `INVALID_BASE32` |
| `isBase58` | — | constraint | validator | no | yes | `INVALID_BASE58` |
| `isBase58Reg` | — | constraint | validator | no | yes | `INVALID_BASE58REG` |
| `isBase64` | — | constraint | validator | no | yes | `INVALID_BASE64` |
| `isBase64UrlWithoutPadding` | — | constraint | validator | no | yes | `INVALID_BASE64URLWITHOUTPADDING` |
| `isBase64UrlWithPadding` | — | constraint | validator | no | yes | `INVALID_BASE64URLWITHPADDING` |
| `isBase64WithoutPadding` | — | constraint | validator | no | yes | `INVALID_BASE64WITHOUTPADDING` |
| `isBase64WithPadding` | — | constraint | validator | no | yes | `INVALID_BASE64WITHPADDING` |
| `isBech32` | — | constraint | validator | no | yes | `INVALID_BECH32` |
| `isBefore` | — | constraint | validator | no | yes | `INVALID_BEFORE` |
| `isBIC` | — | constraint | validator | no | yes | `INVALID_BIC` |
| `isBoolean` | — | constraint | validator | no | yes | `INVALID_BOOLEAN` |
| `isBtcAddress` | — | constraint | validator | no | yes | `INVALID_BTCADDRESS` |
| `isByteLength` | — | constraint | validator | no | yes | `INVALID_BYTELENGTH` |
| `isCharsetRegex` | — | constraint | validator | no | yes | `INVALID_CHARSETREGEX` |
| `isCity` | — | constraint | validator | no | yes | `INVALID_CITY` |
| `isCmacAddress48` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS48` |
| `isCmacAddress48NoSeparators` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS48NOSEPARATORS` |
| `isCmacAddress48WithDots` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS48WITHDOTS` |
| `isCmacAddress64` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS64` |
| `isCmacAddress64NoSeparators` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS64NOSEPARATORS` |
| `isCmacAddress64WithDots` | — | constraint | validator | no | yes | `INVALID_CMACADDRESS64WITHDOTS` |
| `isCountry` | — | constraint | validator | no | yes | `INVALID_COUNTRY` |
| `isCreditCard` | — | constraint | validator | no | yes | `INVALID_CREDITCARD` |
| `isCrockfordBase32` | — | constraint | validator | no | yes | `INVALID_CROCKFORDBASE32` |
| `isCurrency` | — | constraint | validator | no | yes | `INVALID_CURRENCY` |
| `isDataURI` | — | constraint | validator | no | yes | `INVALID_DATAURI` |
| `isDate` | — | constraint | validator | no | yes | `INVALID_DATE` |
| `isDateISO` | — | constraint | validator | no | yes | `INVALID_DATEISO` |
| `isDecimal` | — | constraint | validator | no | yes | `INVALID_DECIMAL` |
| `isDefaultMaxEmailLength` | — | constraint | validator | no | yes | `INVALID_DEFAULTMAXEMAILLENGTH` |
| `isDiscoverExpirationDate` | — | constraint | validator | no | yes | `INVALID_DISCOVEREXPIRATIONDATE` |
| `isDiscoverNameOnCard` | — | constraint | validator | no | yes | `INVALID_DISCOVERNAMEONCARD` |
| `isDiscoverNumber` | — | constraint | validator | no | yes | `INVALID_DISCOVERNUMBER` |
| `isDiscoverSecurityCode` | — | constraint | validator | no | yes | `INVALID_DISCOVERSECURITYCODE` |
| `isDivisibleBy` | — | constraint | validator | no | yes | `INVALID_DIVISIBLEBY` |
| `isEAN` | — | constraint | validator | no | yes | `INVALID_EAN` |
| `isEmail` | — | constraint | validator | no | yes | `INVALID_EMAIL` |
| `isEmail1` | — | constraint | validator | no | yes | `INVALID_EMAIL1` |
| `isEmailUserPart` | — | constraint | validator | no | yes | `INVALID_EMAILUSERPART` |
| `isEmailUserUtf8Part` | — | constraint | validator | no | yes | `INVALID_EMAILUSERUTF8PART` |
| `isEth` | — | constraint | validator | no | yes | `INVALID_ETH` |
| `isEthereumAddress` | — | constraint | validator | no | yes | `INVALID_ETHEREUMADDRESS` |
| `isFactor` | — | constraint | validator | no | yes | `INVALID_FACTOR` |
| `isFirstname` | — | constraint | validator | no | yes | `INVALID_FIRSTNAME` |
| `isFloat` | — | constraint | validator | no | yes | `INVALID_FLOAT` |
| `isForeightContainerID` | — | constraint | validator | no | yes | `INVALID_FOREIGHTCONTAINERID` |
| `isFQDN` | — | constraint | validator | no | yes | `INVALID_FQDN` |
| `isFullWidth` | — | constraint | validator | no | yes | `INVALID_FULLWIDTH` |
| `isFunction` | — | constraint | validator | no | yes | `INVALID_FUNCTION` |
| `isGmailUserPart` | — | constraint | validator | no | yes | `INVALID_GMAILUSERPART` |
| `isHalfWidth` | — | constraint | validator | no | yes | `INVALID_HALFWIDTH` |
| `isHash` | — | constraint | validator | no | yes | `INVALID_HASH` |
| `isHexadecimal` | — | constraint | validator | no | yes | `INVALID_HEXADECIMAL` |
| `isHexcolor` | — | constraint | validator | no | yes | `INVALID_HEXCOLOR` |
| `isHexColor` | — | constraint | validator | no | yes | `INVALID_HEXCOLOR` |
| `isHSL` | — | constraint | validator | no | yes | `INVALID_HSL` |
| `isHslComma` | — | constraint | validator | no | yes | `INVALID_HSLCOMMA` |
| `isHslSpace` | — | constraint | validator | no | yes | `INVALID_HSLSPACE` |
| `isIBAN` | — | constraint | validator | no | yes | `INVALID_IBAN` |
| `isIdentityCard` | — | constraint | validator | no | yes | `INVALID_IDENTITYCARD` |
| `isIMEI` | — | constraint | validator | no | yes | `INVALID_IMEI` |
| `isImeiRegexWithHyphens` | — | constraint | validator | no | yes | `INVALID_IMEIREGEXWITHHYPHENS` |
| `isImeiRegexWithoutHyphens` | — | constraint | validator | no | yes | `INVALID_IMEIREGEXWITHOUTHYPHENS` |
| `isIn` | — | constraint | validator | no | yes | `INVALID_IN` |
| `isInt` | — | constraint | validator | no | yes | `INVALID_INT` |
| `isIntLeadingZeroes` | — | constraint | validator | no | yes | `INVALID_INTLEADINGZEROES` |
| `isIP` | — | constraint | validator | no | yes | `INVALID_IP` |
| `isIPRange` | — | constraint | validator | no | yes | `INVALID_IPRANGE` |
| `isIpv4` | — | constraint | validator | no | yes | `INVALID_IPV4` |
| `isIPv4AddressFormat` | — | constraint | validator | no | yes | `INVALID_IPV4ADDRESSFORMAT` |
| `isIPv4AddressRegExp` | — | constraint | validator | no | yes | `INVALID_IPV4ADDRESSREGEXP` |
| `isIPv4SegmentFormat` | — | constraint | validator | no | yes | `INVALID_IPV4SEGMENTFORMAT` |
| `isIpv6` | — | constraint | validator | no | yes | `INVALID_IPV6` |
| `isIPv6AddressRegExp` | — | constraint | validator | no | yes | `INVALID_IPV6ADDRESSREGEXP` |
| `isIPv6SegmentFormat` | — | constraint | validator | no | yes | `INVALID_IPV6SEGMENTFORMAT` |
| `isIsBICReg` | — | constraint | validator | no | yes | `INVALID_ISBICREG` |
| `isISBN` | — | constraint | validator | no | yes | `INVALID_ISBN` |
| `isIsDigit` | — | constraint | validator | no | yes | `INVALID_ISDIGIT` |
| `isIsin` | — | constraint | validator | no | yes | `INVALID_ISIN` |
| `isISIN` | — | constraint | validator | no | yes | `INVALID_ISIN` |
| `isIsISO6346Str` | — | constraint | validator | no | yes | `INVALID_ISISO6346STR` |
| `isISO15924` | — | constraint | validator | no | yes | `INVALID_ISO15924` |
| `isISO31661Alpha2` | — | constraint | validator | no | yes | `INVALID_ISO31661ALPHA2` |
| `isISO31661Alpha3` | — | constraint | validator | no | yes | `INVALID_ISO31661ALPHA3` |
| `isISO31661Numeric` | — | constraint | validator | no | yes | `INVALID_ISO31661NUMERIC` |
| `isISO4217` | — | constraint | validator | no | yes | `INVALID_ISO4217` |
| `isISO6346` | — | constraint | validator | no | yes | `INVALID_ISO6346` |
| `isISO6391` | — | constraint | validator | no | yes | `INVALID_ISO6391` |
| `isIso8601` | — | constraint | validator | no | yes | `INVALID_ISO8601` |
| `isISO8601` | — | constraint | validator | no | yes | `INVALID_ISO8601` |
| `isIso8601StrictSeparator` | — | constraint | validator | no | yes | `INVALID_ISO8601STRICTSEPARATOR` |
| `isIsrc` | — | constraint | validator | no | yes | `INVALID_ISRC` |
| `isISRC` | — | constraint | validator | no | yes | `INVALID_ISRC` |
| `isIsRoutingReg` | — | constraint | validator | no | yes | `INVALID_ISROUTINGREG` |
| `isIssn` | — | constraint | validator | no | yes | `INVALID_ISSN` |
| `isISSN` | — | constraint | validator | no | yes | `INVALID_ISSN` |
| `isJSON` | — | constraint | validator | no | yes | `INVALID_JSON` |
| `isJWT` | — | constraint | validator | no | yes | `INVALID_JWT` |
| `isLastname` | — | constraint | validator | no | yes | `INVALID_LASTNAME` |
| `isLat` | — | constraint | validator | no | yes | `INVALID_LAT` |
| `isLatDMS` | — | constraint | validator | no | yes | `INVALID_LATDMS` |
| `isLatLong` | — | constraint | validator | no | yes | `INVALID_LATLONG` |
| `isLength` | — | constraint | validator | no | yes | `INVALID_LENGTH` |
| `isLicensePlate` | — | constraint | validator | no | yes | `INVALID_LICENSEPLATE` |
| `isLocale` | — | constraint | validator | no | yes | `INVALID_LOCALE` |
| `isLong` | — | constraint | validator | no | yes | `INVALID_LONG` |
| `isLongDMS` | — | constraint | validator | no | yes | `INVALID_LONGDMS` |
| `isLowercase` | — | constraint | validator | no | yes | `INVALID_LOWERCASE` |
| `isLuhnNumber` | — | constraint | validator | no | yes | `INVALID_LUHNNUMBER` |
| `isMACAddress` | — | constraint | validator | no | yes | `INVALID_MACADDRESS` |
| `isMagnetURI` | — | constraint | validator | no | yes | `INVALID_MAGNETURI` |
| `isMagnetURIComponent` | — | constraint | validator | no | yes | `INVALID_MAGNETURICOMPONENT` |
| `isMailtoURI` | — | constraint | validator | no | yes | `INVALID_MAILTOURI` |
| `isMasterExpirationDate` | — | constraint | validator | no | yes | `INVALID_MASTEREXPIRATIONDATE` |
| `isMasterNameOnCard` | — | constraint | validator | no | yes | `INVALID_MASTERNAMEONCARD` |
| `isMasterNumber` | — | constraint | validator | no | yes | `INVALID_MASTERNUMBER` |
| `isMasterSecurityCode` | — | constraint | validator | no | yes | `INVALID_MASTERSECURITYCODE` |
| `isMd5` | — | constraint | validator | no | yes | `INVALID_MD5` |
| `isMD5` | — | constraint | validator | no | yes | `INVALID_MD5` |
| `isMimeType` | — | constraint | validator | no | yes | `INVALID_MIMETYPE` |
| `isMimeTypeMultipart` | — | constraint | validator | no | yes | `INVALID_MIMETYPEMULTIPART` |
| `isMimeTypeSimple` | — | constraint | validator | no | yes | `INVALID_MIMETYPESIMPLE` |
| `isMimeTypeText` | — | constraint | validator | no | yes | `INVALID_MIMETYPETEXT` |
| `isMobilePhone` | — | constraint | validator | no | yes | `INVALID_MOBILEPHONE` |
| `isMongoId` | — | constraint | validator | no | yes | `INVALID_MONGOID` |
| `isMultibyte` | — | constraint | validator | no | yes | `INVALID_MULTIBYTE` |
| `isNickname` | — | constraint | validator | no | yes | `INVALID_NICKNAME` |
| `isNumeric` | — | constraint | validator | no | yes | `INVALID_NUMERIC` |
| `isNumericNoSymbols` | — | constraint | validator | no | yes | `INVALID_NUMERICNOSYMBOLS` |
| `isObject` | — | constraint | validator | no | yes | `INVALID_OBJECT` |
| `isOctal` | — | constraint | validator | no | yes | `INVALID_OCTAL` |
| `isPassportNumber` | — | constraint | validator | no | yes | `INVALID_PASSPORTNUMBER` |
| `isPassword` | — | constraint | validator | no | yes | `INVALID_PASSWORD` |
| `isPasswordConfirmation` | — | constraint | validator | no | yes | `INVALID_PASSWORDCONFIRMATION` |
| `isPhone` | — | constraint | validator | no | yes | `INVALID_PHONE` |
| `isPort` | — | constraint | validator | no | yes | `INVALID_PORT` |
| `isPossibleIsbn10` | — | constraint | validator | no | yes | `INVALID_POSSIBLEISBN10` |
| `isPossibleIsbn13` | — | constraint | validator | no | yes | `INVALID_POSSIBLEISBN13` |
| `isPostalCode` | — | constraint | validator | no | yes | `INVALID_POSTALCODE` |
| `isQuotedEmailUser` | — | constraint | validator | no | yes | `INVALID_QUOTEDEMAILUSER` |
| `isQuotedEmailUserUtf8` | — | constraint | validator | no | yes | `INVALID_QUOTEDEMAILUSERUTF8` |
| `isRFC3339` | — | constraint | validator | no | yes | `INVALID_RFC3339` |
| `isRgbaColor` | — | constraint | validator | no | yes | `INVALID_RGBACOLOR` |
| `isRgbaColorPercent` | — | constraint | validator | no | yes | `INVALID_RGBACOLORPERCENT` |
| `isRgbColor` | — | constraint | validator | no | yes | `INVALID_RGBCOLOR` |
| `isRgbColorPercent` | — | constraint | validator | no | yes | `INVALID_RGBCOLORPERCENT` |
| `isSemVer` | — | constraint | validator | no | yes | `INVALID_SEMVER` |
| `isSlug` | — | constraint | validator | no | yes | `INVALID_SLUG` |
| `isSplitNameAddress` | — | constraint | validator | no | yes | `INVALID_SPLITNAMEADDRESS` |
| `isSsn` | — | constraint | validator | no | yes | `INVALID_SSN` |
| `isStartsWithRgb` | — | constraint | validator | no | yes | `INVALID_STARTSWITHRGB` |
| `isState` | — | constraint | validator | no | yes | `INVALID_STATE` |
| `isString` | — | constraint | validator | no | yes | `INVALID_STRING` |
| `isStrongPassword` | — | constraint | validator | no | yes | `INVALID_STRONGPASSWORD` |
| `isSubject` | — | constraint | validator | no | yes | `INVALID_SUBJECT` |
| `isSubnetMaybe` | — | constraint | validator | no | yes | `INVALID_SUBNETMAYBE` |
| `isSurrogatePair` | — | constraint | validator | no | yes | `INVALID_SURROGATEPAIR` |
| `isTime24` | — | constraint | validator | no | yes | `INVALID_TIME24` |
| `isULID` | — | constraint | validator | no | yes | `INVALID_ULID` |
| `isUrl` | `isURL` | constraint | validator | no | yes | `INVALID_URL` |
| `isUsername` | — | constraint | validator | no | yes | `INVALID_USERNAME` |
| `isUuid` | `isUUID` | constraint | validator | no | yes | `INVALID_UUID` |
| `isV4Subnet` | — | constraint | validator | no | yes | `INVALID_V4SUBNET` |
| `isV6Subnet` | — | constraint | validator | no | yes | `INVALID_V6SUBNET` |
| `isValidAttribute` | — | constraint | validator | no | yes | `INVALID_VALIDATTRIBUTE` |
| `isValidData` | — | constraint | validator | no | yes | `INVALID_VALIDDATA` |
| `isValidEanRegex` | — | constraint | validator | no | yes | `INVALID_VALIDEANREGEX` |
| `isValidMediaType` | — | constraint | validator | no | yes | `INVALID_VALIDMEDIATYPE` |
| `isVisaExpirationDate` | — | constraint | validator | no | yes | `INVALID_VISAEXPIRATIONDATE` |
| `isVisaNameOnCard` | — | constraint | validator | no | yes | `INVALID_VISANAMEONCARD` |
| `isVisaNumber` | — | constraint | validator | no | yes | `INVALID_VISANUMBER` |
| `isVisaSecurityCode` | — | constraint | validator | no | yes | `INVALID_VISASECURITYCODE` |
| `isZip` | — | constraint | validator | no | yes | `INVALID_ZIP` |
| `length` | — | constraint | validator | no | yes | `LENGTH` |
| `max` | — | constraint | validator | no | yes | `MAX_VALUE` |
| `maxBytes` | — | constraint | validator | no | yes | `FILE_TOO_LARGE` |
| `maxLength` | — | constraint | validator | no | yes | `MAX_LENGTH` |
| `mime` | — | constraint | validator | no | yes | `INVALID_MIME_TYPE` |
| `min` | — | constraint | validator | no | yes | `MIN_VALUE` |
| `minBytes` | — | constraint | validator | no | yes | `FILE_TOO_SMALL` |
| `minLength` | — | constraint | validator | no | yes | `MIN_LENGTH` |
| `notIn` | — | constraint | validator | no | yes | `IN_DISALLOWED_VALUES` |
| `regex` | — | constraint | validator | no | yes | `PATTERN_MISMATCH` |
| `size` | — | constraint | validator | no | yes | `SIZE` |
| `startsWith` | — | constraint | validator | no | yes | `STARTS_WITH` |
| `confirmed` | — | relational | validator | no | yes | `CONFIRMED` |
| `different` | — | relational | validator | no | yes | `DIFFERENT` |
| `gteField` | — | relational | validator | no | yes | `GTE_FIELD` |
| `gtField` | — | relational | validator | no | yes | `GT_FIELD` |
| `lteField` | — | relational | validator | no | yes | `LTE_FIELD` |
| `ltField` | — | relational | validator | no | yes | `LT_FIELD` |
| `same` | — | relational | validator | no | yes | `SAME` |
| `exists` | — | async | validator | yes | no | `DOES_NOT_EXIST` |
| `unique` | — | async | validator | yes | no | `NOT_UNIQUE` |
| `blacklist` | — | transform | transformer | no | yes | `TRANSFORM_FAILED` |
| `escape` | — | transform | transformer | no | yes | `TRANSFORM_FAILED` |
| `transform` | — | transform | transformer | no | yes | `TRANSFORM_FAILED` |

## Custom rules

```js
manager.registerRule('corporateDomain', {
  phase: PHASES.CONSTRAINT,
  workerSafe: true,
  code: 'CORPORATE_DOMAIN_REQUIRED',
  message: 'The field {field} must use the corporate domain.',
  validate(value, args) {
    const domain = String(args[0] || 'rawnode.org');
    return typeof value === 'string' && value.toLowerCase().endsWith(`@${domain}`);
  },
});
```

Use explicit metadata for phase, async behavior, worker safety, code, status, severity, owner, and version. Production applications can freeze the registry after boot.

