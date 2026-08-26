
'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto


/**
 * Recursively merges properties from the source object into the target object.
 * Modifies the target object in place.
 * If a property in source is an object (and not an array), it will be deeply merged.
 * Arrays from the source will overwrite arrays in the target, they are not merged.
 *
 * @param {object} target The target object to merge into. This object will be modified.
 * @param {object} source The source object whose properties will be merged into the target.
 * @returns {object} The modified target object.
 */
const deepMerge  = (target, source) => {
    // Ensure target is an object if it's null/undefined, to prevent errors when setting properties
    // Or, you might decide that the caller must always provide a valid object as target.
    // For robustness, if target can be initially undefined/null from a previous layer:
    // target = target || {}; // This is one way, but careful if target could be other falsy values that are valid.
    // A stricter check would be: if (typeof target !== 'object' || target === null) target = {};

    if (typeof target !== 'object' || target === null) {
        // This case implies that if target is not a valid object to merge into,
        // we should perhaps return a deep clone of source or throw an error.
        // For now, assuming target is expected to be a valid object by the caller,
        // or the initial {} in ConfigManager's mergedConfig handles the base case.
        // If source is also not an object, we should handle that gracefully.
    }

    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        // If source is not a mergeable object, return target as is (or handle error)
        return target;
    }

    for (const key in source) {
        if (Object.prototype.hasOwnProperty.call(source, key)) {
            const sourceValue = source[key];
            const targetValue = target[key]; // Get current value in target

            if (sourceValue && typeof sourceValue === "object" && !Array.isArray(sourceValue)) {
                // Source value is an object, so we need to recurse
                if (!targetValue || typeof targetValue !== "object" || Array.isArray(targetValue)) {
                    // If target's corresponding value isn't an object (or is an array),
                    // create a new object on target to merge into.
                    target[key] = {};
                }
                deepMerge(target[key], sourceValue); // Corrected recursive call
            } else {
                // Source value is a primitive, an array, or null.
                // This will overwrite the target's value. Arrays are replaced, not merged.
                target[key] = sourceValue;
            }
        }
    }
    return target;
};

export default { deepMerge };
export  { deepMerge };


