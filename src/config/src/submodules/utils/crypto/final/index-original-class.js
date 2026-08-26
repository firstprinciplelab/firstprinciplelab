"use strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { Transform, Readable, Writable, PassThrough } from "node:stream";


// crypto.utils.js
// src/submodules/utils/crypto/index.js
// moved import for crypto
// moved import for { EventEmitter }// moved import for { Transform, Readable, Writable, PassThrough }

class CryptoUtils extends EventEmitter {
    constructor(options = {}, logger = console) {
        super();
        this.logger = logger;
        this.defaultAlgorithm = options.algorithm || "aes-256-cbc";
        // IMPORTANT: Key management is crucial and complex.
        // This example assumes a key is provided. Secure key derivation (e.g., from password)
        // should use crypto.scrypt or crypto.pbkdf2.
        // IVs should be random per encryption and typically prepended to ciphertext.
        // this.logger.info(`CryptoUtils initialized. Default algorithm: ${this.defaultAlgorithm}`);
    }

    /**
     * Encrypts data (string or Buffer).
     * NOTE: This operation is SYNCHRONOUS and CPU-intensive for large data.
     * For large data, consider using crypto streams or worker threads.
     * @param {string|Buffer} dataToEncrypt The data to encrypt.
     * @param {Buffer} key - The encryption key (e.g., 32 bytes for aes-256).
     * @param {Buffer} iv - The initialization vector (e.g., 16 bytes for aes-256-cbc).
     * @param {string} [algorithm] - The encryption algorithm.
     * @returns {{encryptedData: Buffer, iv: Buffer}}
     */
    encrypt(dataToEncrypt, key, iv, algorithm) {
        algorithm = algorithm || this.defaultAlgorithm;
        this.logger.debug(`Encrypting data with ${algorithm}.`);
        try {
            const cipher = crypto.createCipheriv(algorithm, key, iv);
            let encrypted = cipher.update(dataToEncrypt); // Can be Buffer or string
            encrypted = Buffer.concat([encrypted, cipher.final()]);
            this.logger.debug("Data encrypted successfully.");
            return { encryptedData: encrypted, iv: iv }; // Return IV as it's needed for decryption
        } catch (error) {
            this.logger.error(`Encryption failed with ${algorithm}:`, error);
            throw error;
        }
    }

    /**
     * Decrypts data.
     * NOTE: This operation is SYNCHRONOUS and CPU-intensive for large data.
     * For large data, consider using crypto streams or worker threads.
     * @param {Buffer} encryptedData - The data to decrypt.
     * @param {Buffer} key - The encryption key.
     * @param {Buffer} iv - The initialization vector used for encryption.
     * @param {string} [algorithm] - The encryption algorithm.
     * @returns {Buffer} The decrypted data.
     */
    decrypt(encryptedData, key, iv, algorithm) {
        algorithm = algorithm || this.defaultAlgorithm;
        this.logger.debug(`Decrypting data with ${algorithm}.`);
        try {
            const decipher = crypto.createDecipheriv(algorithm, key, iv);
            let decrypted = decipher.update(encryptedData);
            decrypted = Buffer.concat([decrypted, decipher.final()]);
            this.logger.debug("Data decrypted successfully.");
            return decrypted;
        } catch (error) {
            this.logger.error(`Decryption failed with ${algorithm}:`, error);
            throw error;
        }
    }

    // Utility for generating secure keys and IVs if needed (example)
    generateKey(byteLength = 32) {
        return crypto.randomBytes(byteLength);
    }
    generateIv(byteLength = 16) {
        return crypto.randomBytes(byteLength);
    }
}
export default CryptoUtils;


