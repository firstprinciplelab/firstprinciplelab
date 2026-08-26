'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto

/**
 * Recursively traverses a value (string, array, or object) and substitutes
 * placeholders like ${VAR_NAME} with their corresponding environment variable values.
 *
 * - For string values, it performs direct substitution.
 * - For arrays, it processes each element and returns a new array.
 * - For objects, it processes each property value and returns a new object.
 *
 * Environment variable values are type-converted:
 * - "true" (case-insensitive) becomes boolean true.
 * - "false" (case-insensitive) becomes boolean false.
 * - Numeric strings become numbers (if they are not empty or just whitespace).
 * - Other values remain strings.
 *
 * If an environment variable is not found, the placeholder string (e.g., "${VAR_NAME}")
 * is left unchanged in the output.
 *
 * This function is non-mutating for objects and arrays; it always returns a new
 * instance if transformations occur.
 *
 * @param {any} value The value to process (string, array, object, or other primitives).
 * @returns {any} The value with environment variables substituted. Returns a new array or object
 * if the input was an array or object. Primitives are returned as is if not strings
 * requiring substitution.
 */
const substituteEnvVariables  = (value) => {
    if (typeof value === "string") {
        return value.replace(/\$\{([^}]+)\}/g, (match, varName) => {
            const envValue = process.env[varName];
            if (envValue !== undefined) {
                const lowerEnvValue = envValue.toLowerCase();
                if (lowerEnvValue === "true") return true;
                if (lowerEnvValue === "false") return false;

                // Ensure that the string isn't empty or just whitespace before converting to Number
                // and that Number() conversion doesn't result in NaN for non-numeric strings.
                const trimmedEnvValue = envValue.trim();
                if (trimmedEnvValue !== "") {
                    const num = Number(envValue); // Use original envValue for Number conversion
                    if (!isNaN(num)) return num;
                }
                return envValue; // Return original string value if not boolean or number
            }
            return match; // Variable not found, return original placeholder
        });
    } else if (Array.isArray(value)) {
        // .map inherently creates a new array
        return value.map(item => exports.substituteEnvVariables(item)); // Correct recursive call
    } else if (value !== null && typeof value === "object") {
        const newObj = {}; // Create a new object (non-mutating)
        for (const key in value) {
            if (Object.prototype.hasOwnProperty.call(value, key)) {
                newObj[key] = exports.substituteEnvVariables(value[key]); // Correct recursive call
            }
        }
        return newObj;
    }

    // For null, numbers, booleans, or any other type not handled above, return as is.
    return value;
};

export default { substituteEnvVariables };
export  { substituteEnvVariables };


