// compression.utils.js
const zlib = require("zlib");
const { promisify } = require("util");

// Promisify zlib functions for cleaner async/await usage
const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);
const deflateAsync = promisify(zlib.deflate);
const inflateAsync = promisify(zlib.inflate);
// Add brotli if needed and available:
// const brotliCompressAsync = promisify(zlib.brotliCompress);
// const brotliDecompressAsync = promisify(zlib.brotliDecompress);

class CompressionUtils {
    constructor(options = {}, logger = console) {
        this.logger = logger;
        this.defaultGzipOptions = options.gzipOptions || {};
        this.defaultGunzipOptions = options.gunzipOptions || {};
        // ... options for deflate, inflate, brotli
        // this.logger.info("CompressionUtils initialized.");
    }

    /**
     * Asynchronously compresses data using Gzip.
     * @param {Buffer|string} input The data to compress.
     * @param {object} [options] zlib.gzip options.
     * @returns {Promise<Buffer>} A promise that resolves with the compressed buffer.
     */
    async gzip(input, options) {
        try {
            this.logger.debug("Gzipping data...");
            const compressed = await gzipAsync(input, { ...this.defaultGzipOptions, ...options });
            this.logger.debug("Data gzipped successfully.");
            return compressed;
        } catch (error) {
            this.logger.error("Gzip compression failed:", error);
            throw error;
        }
    }

    /**
     * Asynchronously decompresses Gzip data.
     * @param {Buffer} input The compressed data.
     * @param {object} [options] zlib.gunzip options.
     * @returns {Promise<Buffer>} A promise that resolves with the decompressed buffer.
     */
    async gunzip(input, options) {
        try {
            this.logger.debug("Gunzipping data...");
            const decompressed = await gunzipAsync(input, { ...this.defaultGunzipOptions, ...options });
            this.logger.debug("Data gunzipped successfully.");
            return decompressed;
        } catch (error) {
            this.logger.error("Gunzip decompression failed:", error);
            throw error;
        }
    }

    // Similar methods for deflate/inflate if needed:
    // async deflate(input, options) { /* ... uses deflateAsync ... */ }
    // async inflate(input, options) { /* ... uses inflateAsync ... */ }
}
module.exports = CompressionUtils;
