"use strict";
const { REGEX, validateField } = require("../regex");
const types = require("../types");
const { EventEmitter } = require("node:events");

class Validator extends EventEmitter {
     static isEmpty(value) {
    return value === undefined || value === null || value === '';
  }
  static required(value)  { return !Validator.isEmpty(value); }


    static type(value, t)   {
    if (Validator.isEmpty(value)) return true;
    switch (String(t).toLowerCase()) {
      case 'string':  return typeof value === 'string';
      case 'number':  return typeof value === 'number' && !isNaN(value);
      case 'boolean': return typeof value === 'boolean';
      case 'object':  return value && typeof value==='object' && !Array.isArray(value);
      case 'array':   return Array.isArray(value);
      case 'date':    return Object.prototype.toString.call(value)==='[object Date]' && !isNaN(value);
      default:        return false;
    }
  }

 static minLength(v,n){ return Validator.isEmpty(v)|| (v.length>=n); }
  static maxLength(v,n){ return Validator.isEmpty(v)|| (v.length<=n); }
  static min(v,n){       return Validator.isEmpty(v)|| (typeof v==='number' && v>=n);}
  static max(v,n){       return Validator.isEmpty(v)|| (typeof v==='number' && v<=n);}
  static regex(v,p){
    if (Validator.isEmpty(v)) return true;
    if (typeof v !== 'string') return false;
    const pattern = p instanceof RegExp ? p : new RegExp(p);
    pattern.lastIndex = 0;
    const valid = pattern.test(v);
    pattern.lastIndex = 0;
    return valid;
  }
    constructor(...options) {
        super();
        options.forEach((option) => {
            if (Object.keys(option).length > 0) {
                Object.keys(option).forEach((key) => {
                    if (!this[key] && Object.prototype.toString.call(option) === "[object Object]") Object.assign(this, { [key]: option[key] });
                });
            }
        });
    }
    
}

// ―― Attach all your custom types exactly once ――
Object.entries(types).forEach(([name, fn]) => {
  if (!Validator[name]) Validator[name] = fn;
});

// ―― Attach `isX` for each REGEX rule ――
Object.keys(REGEX).forEach(key => {
  const method = `is${key.charAt(0).toUpperCase()+key.slice(1)}`;
  if (!Validator[method]) {
    Validator[method] = value => {
      if (Validator.isEmpty(value)) return false;
      return validateField(key, value);
    };
  }
});

// Acronym-preserving aliases used by the fluent/compiler API. These are
// additive: the original isUrl/isUuid methods remain available.
Validator.isURL = Validator.isURL || ((value, ...args) => Validator.isUrl(value, ...args));

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-([1-8])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
Validator.isUUID = Validator.isUUID || ((value, version = undefined) => {
  if (Validator.isEmpty(value) || typeof value !== 'string') return false;
  const match = UUID_PATTERN.exec(value);
  if (!match) return false;
  if (version == null || version === '' || version === 'all' || version === 'loose') return true;
  const accepted = (Array.isArray(version) ? version : [version]).map((item) => String(item).toLowerCase().replace(/^v/, ''));
  return accepted.includes(match[1].toLowerCase());
});
// Keep legacy casing behavior while accepting the optional version argument.
Validator.isUuid = Validator.isUUID;

const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i;
Validator.isULID = Validator.isULID || ((value) => typeof value === 'string' && ULID_PATTERN.test(value));
// Expose the Validator and SchemaValidator classes for use in RawNodeMVC.
module.exports = Validator;


// // ―― Attach all your custom types exactly once ――
// Object.entries(types).forEach(([name, fn]) => {
//   if (!Validator[name]) Validator[name] = fn;
// });

// // Add is methods for each supported type
// for (let field in REGEX) {
//     if (!Validator[`is${field.charAt(0).toUpperCase() + field.slice(1)}`]) {
//         Validator[`is${field.charAt(0).toUpperCase() + field.slice(1)}`] = function (value) {
//             if (Validator.isEmpty(value)) return false;
//             return validateField(field, value);
//         };
//     }
// }
// Object.keys(types).forEach((type) => {
//     if (!Validator[type]) {
//         Validator[type] = types[type];
//     }
// });




