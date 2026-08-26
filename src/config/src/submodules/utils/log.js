'use strict';
import fs from "fs";
import crypto from "crypto";


// src/submodules/utils/index.js
// moved import for fs// moved import for crypto

const log = (message, level = "info") => {
    const formatted = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
    if (process.env.CONFIG_VERBOSE === "true") {
        console.log(formatted);
    }
    if (process.env.CONFIG_LOG_FILE) {
        fs.appendFile(process.env.CONFIG_LOG_FILE, formatted + "\n", (err) => {
            if (err) console.error("Error writing log to file:", err);
        });
    }
};

export default { log };
export  { log };

