'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto

/**
 * Validates a configuration object against a lightweight schema.
 *
 * The schema defines expected keys and their types. Supported type strings in the schema are:
 * "string", "number", "boolean", "array", "object".
 * If a schema property is an object, it's treated as a nested schema for validating
 * a nested object in the configuration.
 *
 * All keys defined in the schema are treated as required in the configuration.
 * This validator does not support optional keys or more advanced validation rules
 * (e.g., enums, regex, value ranges).
 *
 * @param {object} config The configuration object to validate.
 * @param {object} schema The schema object to validate against.
 * @param {string} configName A descriptive name for the configuration being validated (e.g., "app", "database"), used in error messages.
 * @param {string} [currentPath=""] The current path within the object structure, used for error reporting (primarily for internal recursive calls).
 * @returns {string[]} An array of error messages. An empty array indicates successful validation.
 */
const validateConfig = (config, schema, configName, currentPath = "") => {
    let errors = [];

    if (typeof schema !== 'object' || schema === null) {
        // This shouldn't happen if used correctly, but a guard for schema might be useful.
        // Or assume schema is always a valid object.
        errors.push(`Invalid schema provided for validation at path: "${currentPath || '(root)'}". Schema must be an object.`);
        return errors;
    }
    if (typeof config !== 'object' || config === null) {
         errors.push(`Configuration at path "${currentPath || '(root)'}" must be an object to be validated against the schema, but got ${config === null ? 'null' : typeof config}.`);
        return errors; // Cannot validate further if config itself is not an object
    }


    for (const key in schema) {
        // We iterate over schema keys because schema defines the contract.
        if (Object.prototype.hasOwnProperty.call(schema, key)) {
            const fullPath = currentPath ? `${currentPath}.${key}` : key;
            const expectedSchemaType = schema[key];
            const actualValue = config[key];

            if (!Object.prototype.hasOwnProperty.call(config, key)) {
                errors.push(`Missing required key "${fullPath}" in "${configName}" configuration.`);
            } else {
                if (typeof expectedSchemaType === "string") {
                    // Schema specifies a type string (e.g., "string", "array", "object")
                    switch (expectedSchemaType) {
                        case "string":
                            if (typeof actualValue !== "string") {
                                errors.push(`Key "${fullPath}" in "${configName}" expected to be a string but got ${typeof actualValue}.`);
                            }
                            break;
                        case "number":
                            if (typeof actualValue !== "number" || isNaN(actualValue)) {
                                errors.push(`Key "${fullPath}" in "${configName}" expected to be a number but got ${typeof actualValue}.`);
                            }
                            break;
                        case "boolean":
                            if (typeof actualValue !== "boolean") {
                                errors.push(`Key "${fullPath}" in "${configName}" expected to be a boolean but got ${typeof actualValue}.`);
                            }
                            break;
                        case "array":
                            if (!Array.isArray(actualValue)) {
                                errors.push(`Key "${fullPath}" in "${configName}" expected to be an array but got ${typeof actualValue}.`);
                            }
                            break;
                        case "object":
                            if (typeof actualValue !== "object" || actualValue === null || Array.isArray(actualValue)) {
                                errors.push(`Key "${fullPath}" in "${configName}" expected to be an object but got ${Array.isArray(actualValue) ? "array" : (actualValue === null ? "null" : typeof actualValue)}.`);
                            }
                            break;
                        default:
                            errors.push(`Unsupported schema type "${expectedSchemaType}" for key "${fullPath}" in "${configName}".`);
                    }
                } else if (typeof expectedSchemaType === "object" && expectedSchemaType !== null && !Array.isArray(expectedSchemaType)) {
                    // Schema specifies a nested object, so recurse
                    if (typeof actualValue !== "object" || actualValue === null || Array.isArray(actualValue)) {
                        errors.push(`Key "${fullPath}" in "${configName}" expected to be an object (for nested validation) but got ${Array.isArray(actualValue) ? "array" : (actualValue === null ? "null" : typeof actualValue)}.`);
                    } else {
                        // Corrected recursive call: using the function's own name
                        errors = errors.concat(validateConfig(actualValue, expectedSchemaType, configName, fullPath));
                    }
                } else {
                    errors.push(`Invalid schema definition for key "${fullPath}" in "${configName}". Expected a type string or a nested schema object.`);
                }
            }
        }
    }
    return errors;
};

export default { validateConfig };
export  { validateConfig };


