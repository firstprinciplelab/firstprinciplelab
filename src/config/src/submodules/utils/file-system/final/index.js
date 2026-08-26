"use strict";
import fs from "fs";
import path from "path";
import { EventEmitter } from "node:events";
import { Transform, Readable, Writable, PassThrough } from "node:stream";


// src/submodules/utils/file-system-utils/index.js

// file-system.utils.js// moved import for fs
const { promises: fsPromises } = fs;// moved import for path
// moved import for { EventEmitter }// moved import for { Transform, Readable, Writable, PassThrough } // For stream-returning methods

class FileSystemUtils extends EventEmitter {
    constructor(options = {}, logger = console) {
        super();
        this.logger = logger;
        // Any FS specific options can be handled here
        // For example: this.basePath = options.basePath || process.cwd();
    }

    /**
     * Joins the specified path with a base path (e.g., process.cwd() or a configured base).
     * (The original 'path' method in Transformer seemed to use process.cwd() by default)
     */
    resolvePath(subPath = "", basePath = process.cwd()) {
        return path.join(basePath, subPath);
    }

    /**
     * Creates a writable stream to a file.
     * @param {string} filePath - The path to the file.
     * @param {object} [streamOptions] - Options for fs.createWriteStream.
     * Defaults ensure utf-8 encoding and auto-destroy.
     * 'objectMode' is NOT set to true by default as file streams
     * natively handle Buffers or strings.
     * @returns {fs.WriteStream}
     */
    createWriteStream(filePath, streamOptions = { encoding: "utf-8", autoDestroy: true }) {
        // Note: objectMode is intentionally omitted from defaults here.
        // If a user passes objectMode:true, it will be respected, but it's not the default.
        this.logger.info(`Creating writable stream for: ${filePath} with options: ${JSON.stringify(streamOptions)}`);
        return fs.createWriteStream(filePath, streamOptions);
    }

    createWriteStreamOLD(filePath, streamOptions = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        this.logger.info(`Creating writable stream for: ${filePath}`);
        return fs.createWriteStream(filePath, streamOptions);
    }
    /**
     * Creates a readable stream from a file.
     * @param {string} filePath - The path to the file.
     * @param {object} [streamOptions] - Options for fs.createReadStream.
     * Defaults ensure utf-8 encoding (for text files) and auto-destroy.
     * 'objectMode' is NOT set to true by default.
     * @returns {fs.ReadStream}
     */
    createReadStream(filePath, streamOptions = { encoding: "utf-8", autoDestroy: true }) {
        // Note: objectMode is intentionally omitted from defaults here.
        this.logger.info(`Creating readable stream for: ${filePath} with options: ${JSON.stringify(streamOptions)}`);
        return fs.createReadStream(filePath, streamOptions);
    }

    createReadStreamOLD(filePath, streamOptions = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        this.logger.info(`Creating readable stream for: ${filePath}`);
        return fs.createReadStream(filePath, streamOptions);
    }

    async recursivelyCreateDirectoryAsync(directoryPath) {
        try {
            const createdPath = await fsPromises.mkdir(directoryPath, { recursive: true });
            if (createdPath) {
                this.logger.info(`Directory created: ${createdPath}`);
            } else {
                this.logger.info(`Directory already exists: ${directoryPath}`);
            }
            return createdPath;
        } catch (error) {
            this.logger.error(`Error creating directory ${directoryPath}: ${error.message}`);
            throw error;
        }
    }

    /**
     * Asynchronously creates a directory (and its parents if they don't exist)
     * and then writes content to a file within that directory.
     *
     * @param {string} filePath - The full path to the file to be created.
     * @param {string|Buffer|Uint8Array} [content=""] - The content to write to the file.
     * @param {object} [options={}] - Options for writing the file.
     * @param {string} [options.encoding='utf8'] - Encoding for fsPromises.writeFile.
     * @param {number} [options.mode] - Mode for fsPromises.writeFile.
     * @param {string} [options.flag] - Flag for fsPromises.writeFile (e.g., 'w', 'wx', 'a').
     * @param {boolean} [options.preventOverwrite=false] - If true, and no 'wx' flag is used,
     * the function will not overwrite an existing file
     * and will not throw an error (returns undefined).
     * If 'wx' flag is also used, 'wx' behavior (throwing EEXIST) takes precedence.
     * @returns {Promise<void>} A promise that resolves when the file is created, or rejects on error.
     * Resolves with `undefined` if `preventOverwrite` is true and file exists (and no 'wx' flag).
     */
    async recursivelyCreateFileAsync(filePath, content = "", options = {}) {
        const { preventOverwrite, ...fileWriteOptions } = options; // Separate preventOverwrite

        try {
            // If preventOverwrite is true AND the flag is not 'wx' (which has its own existence check)
            if (preventOverwrite && fileWriteOptions.flag !== "wx") {
                try {
                    await fsPromises.stat(filePath); // Check if file exists
                    this.logger.warn(`File '${filePath}' already exists. Creation skipped due to 'preventOverwrite' option.`);
                    return; // Silently return, file not overwritten
                } catch (statError) {
                    if (statError.code !== "ENOENT") {
                        // If error is not "file not found", rethrow
                        throw statError;
                    }
                    // File does not exist, so proceed to create
                }
            }

            const directoryPath = path.dirname(filePath);
            // Assuming recursivelyCreateDirectoryAsync is another method in this class
            await this.recursivelyCreateDirectoryAsync(directoryPath);

            await fsPromises.writeFile(filePath, content, fileWriteOptions);
            this.logger.info(`File '${filePath}' processed/created successfully.`);
        } catch (error) {
            if (error.code === "EEXIST" && fileWriteOptions.flag === "wx") {
                // This specific error is expected if 'wx' flag is used and file exists.
                // The logger already warned in the previous implementation.
                // Depending on desired behavior, you might just let it throw, or log and not re-throw.
                // For consistency with how 'wx' usually works, re-throwing is standard.
                this.logger.warn(`File '${filePath}' already exists (as per 'wx' flag). Operation failed as expected.`);
            } else if (error.code === "EEXIST" && preventOverwrite) {
                // This case should have been caught by the stat check above if flag wasn't 'wx'.
                // If it reaches here with preventOverwrite and EEXIST, it might be from a race condition
                // or if a flag like 'w' was used with preventOverwrite: true (stat passed, but write failed due to existence).
                this.logger.warn(`File '${filePath}' creation resulted in EEXIST despite preventOverwrite (possibly due to flag or race condition).`);
            } else {
                this.logger.error(`Error creating file '${filePath}': ${error.message}`);
            }
            throw error; // Re-throw the error to the caller
        }
    }

    async recursivelyCreateFileAsyncOLD(filePath, content = "", fileWriteOptions = {}) {
        try {
            // Basic check to prevent overwrite if 'wx' flag is used or explicitly requested
            if (fileWriteOptions.flag === "wx" || (fileWriteOptions.preventOverwrite && !fileWriteOptions.flag)) {
                try {
                    await fsPromises.stat(filePath);
                    this.logger.warn(`File '${filePath}' already exists. Creation skipped.`);
                    return;
                } catch (statError) {
                    if (statError.code !== "ENOENT") throw statError;
                }
            }

            const directoryPath = path.dirname(filePath);
            await this.recursivelyCreateDirectoryAsync(directoryPath);
            await fsPromises.writeFile(filePath, content, fileWriteOptions);
            this.logger.info(`File '${filePath}' created.`);
        } catch (error) {
            if (error.code === "EEXIST" && fileWriteOptions.flag === "wx") {
                this.logger.warn(`File '${filePath}' already exists (flag 'wx' used).`);
            } else {
                this.logger.error(`Error creating file ${filePath}: ${error.message}`);
            }
            throw error;
        }
    }

    async searchFileInDirectoryAsync(directoryPath, targetFileName) {
        try {
            const entries = await fsPromises.readdir(directoryPath, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(directoryPath, entry.name);
                if (entry.isDirectory()) {
                    const foundInSubdirectory = await this.searchFileInDirectoryAsync(fullPath, targetFileName);
                    if (foundInSubdirectory) return foundInSubdirectory;
                } else if (entry.isFile() && entry.name === targetFileName) {
                    return fullPath;
                }
            }
            return null;
        } catch (error) {
            if (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES") {
                this.logger.info(`FSUtil: Could not read directory ${directoryPath}: ${error.message}`);
                return null;
            }
            this.logger.error(`FSUtil: Unexpected error searching in ${directoryPath}: ${error.message}`);
            throw error;
        }
    }

    /**
     * Returns a Readable stream that emits full paths of found files matching targetFileName
     * by recursively searching from directoryPath.
     * @param {string} directoryPath - The path to the directory to start searching from.
     * @param {string} targetFileName - The name of the file to search for.
     * @returns {Readable} - A Readable stream in objectMode that emits string file paths.
     */
    searchFileInDirectoryStream(directoryPath, targetFileName) {
        const stream = new Readable({
            objectMode: true, // We are pushing string paths
            read() {}, // We'll manually push data as it's found
        });

        const search = async (currentDir) => {
            if (!stream.readable) return; // Stop if stream has been destroyed or ended

            let entries;
            try {
                entries = await fsPromises.readdir(currentDir, { withFileTypes: true });
            } catch (error) {
                if (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES") {
                    this.logger.info(`FSUtil: searchFileInDirectoryStream: Could not read directory ${currentDir}: ${error.message}`);
                    return; // Skip unreadable directories
                }
                this.logger.error(`FSUtil: searchFileInDirectoryStream: Error reading directory ${currentDir}: ${error.message}`);
                if (stream.readable) stream.destroy(error); // Emit error on the stream and destroy
                return;
            }

            for (const entry of entries) {
                if (!stream.readable) return; // Check again before processing each entry

                const fullPath = path.join(currentDir, entry.name);
                if (entry.isDirectory()) {
                    await search(fullPath); // Recursively search in subdirectory
                } else if (entry.isFile() && entry.name === targetFileName) {
                    if (!stream.push(fullPath)) {
                        // Backpressure signaled by stream.push() returning false.
                        // A more complex implementation might pause readdir here and resume on 'drain'.
                        // For simplicity, we'll log and continue; a slow consumer might buffer.
                        this.logger.debug(`FSUtil: searchFileInDirectoryStream: backpressure indicated for ${fullPath}, consumer might buffer.`);
                    }
                }
            }
        };

        // Start the search process. When it completes (or errors), end the stream.
        (async () => {
            try {
                await search(directoryPath);
                if (stream.readable) {
                    stream.push(null); // Signal end of stream (EOF)
                }
            } catch (error) {
                // Should be caught by the stream.destroy in search already
                if (stream.readable) {
                    stream.destroy(error);
                }
            }
        })();

        return stream;
    }

    /**
     * Ensures the directory for the file exists and returns a WritableStream to the file.
     * @param {string} filePath - The full path to the file.
     * @param {object} [streamOptions] - Options for fs.createWriteStream.
     * @returns {Promise<fs.WriteStream>} - A promise that resolves with a WritableStream to the file.
     */
    async recursivelyCreateFileAndGetWriteStream(filePath, streamOptions = {}) {
        try {
            const directoryPath = path.dirname(filePath);
            await this.recursivelyCreateDirectoryAsync(directoryPath);

            // Handle 'wx' flag for createWriteStream if desired, similar to recursivelyCreateFileAsync
            // fs.createWriteStream doesn't directly error on 'wx' if file exists until a write,
            // so an explicit check might be needed if strict 'error if exists' on stream creation is required.
            // For simplicity here, we'll let createWriteStream handle its flags.
            // A more robust 'wx' check would involve fsPromises.open(filePath, 'wx') then fs.createWriteStream(null, {fd: openedFd})

            this.logger.info(`Creating writable stream for file (recursive path): ${filePath}`);
            const writableStream = fs.createWriteStream(filePath, streamOptions);
            return writableStream;
        } catch (error) {
            this.logger.error(`Error preparing writable stream for file ${filePath}: ${error.message}`);
            throw error;
        }
    }
}

export default FileSystemUtils;


