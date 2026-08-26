'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto


/**
 * Decrypts an encrypted secret using AES-256-CBC.
 * The secret is assumed to have been encrypted using a corresponding encryptSecret function
 * that produced Base64 output. Requires CONFIG_SECRET_KEY (32-byte hex) and
 * CONFIG_SECRET_IV (16-byte hex) to be set in environment variables.
 *
 * @param {string} encryptedText The Base64 encoded string to decrypt.
 * @returns {string} The decrypted UTF-8 string.
 * @throws {Error} If CONFIG_SECRET_KEY or CONFIG_SECRET_IV are not set.
 * @throws {Error} If decryption fails (e.g., bad key, IV, padding, or corrupted text).
 */
const decryptSecret = (encryptedText) => {
    const keyHex = process.env.CONFIG_SECRET_KEY;
    const ivHex = process.env.CONFIG_SECRET_IV;
    if (!keyHex || !ivHex) {
        throw new Error("Missing CONFIG_SECRET_KEY or CONFIG_SECRET_IV for decryption");
    }
    const key = Buffer.from(keyHex, "hex");
    const iv = Buffer.from(ivHex, "hex");
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    let decrypted = decipher.update(encryptedText, "base64", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
}

export default { decryptSecret };
export { decryptSecret };

