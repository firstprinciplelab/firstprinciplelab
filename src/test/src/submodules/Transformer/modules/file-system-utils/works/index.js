// file-system.utils.js
const fs = require("fs");
const { promises: fsPromises } = fs;
const path = require("path");
const { Readable, Writable } = require("stream"); // For stream-returning methods

class FileSystemUtils {
    constructor(options = {}, logger = console) {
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

    createWriteStream(filePath, streamOptions = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        this.logger.info(`Creating writable stream for: ${filePath}`);
        return fs.createWriteStream(filePath, streamOptions);
    }

    createReadStream(filePath, streamOptions = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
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

    async recursivelyCreateFileAsync(filePath, content = '', fileWriteOptions = {}) {
        try {
            // Basic check to prevent overwrite if 'wx' flag is used or explicitly requested
            if (fileWriteOptions.flag === 'wx' || (fileWriteOptions.preventOverwrite && !fileWriteOptions.flag)) {
                try {
                    await fsPromises.stat(filePath);
                    this.logger.warn(`File '${filePath}' already exists. Creation skipped.`);
                    return; 
                } catch (statError) {
                    if (statError.code !== 'ENOENT') throw statError;
                }
            }

            const directoryPath = path.dirname(filePath);
            await this.recursivelyCreateDirectoryAsync(directoryPath);
            await fsPromises.writeFile(filePath, content, fileWriteOptions);
            this.logger.info(`File '${filePath}' created.`);
        } catch (error) {
             if (error.code === 'EEXIST' && fileWriteOptions.flag === 'wx') {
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
            if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EACCES') {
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
                read() {} // We'll manually push data as it's found
            });
    
            const search = async (currentDir) => {
                if (!stream.readable) return; // Stop if stream has been destroyed or ended
    
                let entries;
                try {
                    entries = await fsPromises.readdir(currentDir, { withFileTypes: true });
                } catch (error) {
                    if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EACCES') {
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
                } catch (error) { // Should be caught by the stream.destroy in search already
                    if (stream.readable) {
                        stream.destroy(error);
                    }
                }
            })();
    
            return stream;
        }

    // Add other FS methods like getFromIterable (adjusting Transformer.from to Readable.from),
    // searchFileInDirectoryStream, recursivelyCreateFileAndGetWriteStream etc.
    // Ensure they use this.logger and this.recursivelyCreateDirectoryAsync etc.
}

module.exports = FileSystemUtils;
