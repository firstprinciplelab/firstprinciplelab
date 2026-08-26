
import fs from "fs";
import path from "path";

// moved import for fs// moved import for path

// Load color palette from JSON file
const translations = {
    en: {
        COLOR_NOT_FOUND: "Color not found in palette",
        INVALID_HEX_CODE: "Invalid hex code format",
    },
    fr: {
        COLOR_NOT_FOUND: "Couleur introuvable dans la palette",
        INVALID_HEX_CODE: "Format de code hexadécimal invalide",
    },
};

class ColorError extends Error {
    /**
     * Create a CouleursError instance.
     * @param {string} message - A human-readable error message.
     * @param {string} code - A unique error code to identify the error type (e.g., 'COLOR_NOT_FOUND').
     * @param {Object} [metadata={}] - Additional metadata for debugging or context.
     * @param {Error} [originalError=null] - The original error if this is a wrapped error.
     */
    constructor(message, code, severity = "ERROR", metadata = {}, originalError = null) {
        super(message);
        this.name = "CouleursError"; // Custom error name
        this.code = code; // Unique error code for identification
        this.metadata = metadata; // Additional context or debugging info
        this.originalError = originalError; // Preserve the original error
        this.timestamp = new Date().toISOString(); // Capture error timestamp
        this.logError(); // Automatically log the error
        this.severity = severity; // Add severity

        // Filter the stack trace
        this.stack = this.formatStackTrace(this.stack);
    }

    async reportError() {
        try {
            const response = await fetch("https://monitoring.example.com/api/errors", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: this.name,
                    code: this.code,
                    message: this.message,
                    metadata: this.metadata,
                    originalError: this.originalError ? this.originalError.message : null,
                    timestamp: this.timestamp,
                }),
            });
            console.log("Error reported:", response.status);
        } catch (err) {
            console.error("Failed to report error:", err.message);
        }
    }

    formatStackTrace(stack) {
        return stack
            .split("\n")
            .filter((line) => line.includes("/path/to/your/module")) // Customize your module path
            .join("\n");
    }

    logError() {
        const logFilePath = path.join(__dirname, "error.log");
        const logMessage = this.toString() + "\n";
        fs.appendFileSync(logFilePath, logMessage, "utf8");
    }
    /**
     * Format the error as a string with all details.
     * @returns {string} - Formatted error string for logging or debugging.
     */
    toString() {
        let errorString = `[${this.timestamp}] ${this.name} (${this.code}): ${this.message}`;
        if (Object.keys(this.metadata).length > 0) {
            errorString += `\nMetadata: ${JSON.stringify(this.metadata, null, 2)}`;
        }
        if (this.originalError) {
            errorString += `\nCaused by: ${this.originalError.name}: ${this.originalError.message}`;
        }
        return errorString;
    }
}

/**
 * Typed errors for color functions.
 */
class ColorParseError extends Error {
  constructor(message, input) {
    super(message);
    this.name = "ColorParseError";
    if (input !== undefined) this.input = input;
  }
}
class ColorRangeError extends Error {
  constructor(message) {
    super(message);
    this.name = "ColorRangeError";
  }
}


export default { ColorParseError, ColorRangeError, ColorError };
