'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto


/**
 * Recursively freezes an object and all its nested objects and arrays.
 * @param {object|Array} object The object or array to deep freeze.
 * @returns {object|Array} The deeply frozen object or array.
 */
const deepFreeze = (object) => {
    if (object && typeof object === 'object' && !Object.isFrozen(object)) {
      Object.freeze(object); // Freeze the current object/array
  
      // Iterate over own properties for objects, or elements for arrays
      Object.getOwnPropertyNames(object).forEach(prop => {
        const propValue = object[prop];
        // Recurse if the property is an object or array and not already frozen.
        // This check also implicitly handles primitives, which cannot be frozen.
        if (propValue && typeof propValue === 'object' && !Object.isFrozen(propValue)) {
          deepFreeze(propValue);
        }
      });
    }
    return object;
  };

export default { deepFreeze };
export { deepFreeze };


