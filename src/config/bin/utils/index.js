"use strict";import * as __tmp_fs from "fs";
import path from "path";
import { spawn } from "child_process";

// moved import for { spawn }const fs = __tmp_fs.promises;// moved import for path

/**
 * Executes a command with flexible configuration options
 * @param {string|string[]|Object} config - Command configuration
 * @returns {Promise<ChildProcess>} Child process instance
 */
const executeCommand = async (config) => {
    // Normalize configuration
    if (typeof config === "string" || Array.isArray(config)) {
        config = { args: config };
    }

    config = config || {};

    // Destructure with sensible defaults
    const { command = "node", args = ["tools/build-config-sapshot.js"], options = {}, handlers = {}, createIfMissing = false, template = null } = config;

    const normalizedArgs = Array.isArray(args) ? args : [args];

    const spawnOptions = {
        stdio: "pipe",
        cwd: process.cwd(),
        ...options,
    };

    // Default handlers
    const {
        onStdout = (data) => console.log(`STDOUT: ${data.toString().trim()}`),
        onStderr = (data) => console.error(`STDERR: ${data.toString().trim()}`),
        onClose = (code) => console.log(`Process exited with code ${code}`),
        onError = (error) => console.error("Failed to start process:", error),
        onFileCreated = (filePath) => console.log(`📁 Created missing file: ${filePath}`),
        onFileExists = (filePath) => {}, // New handler for when file already exists
    } = handlers;

    // Handle file creation if requested
    if (createIfMissing && normalizedArgs.length > 0) {
        const scriptPath = normalizedArgs[0];
        const fullPath = path.resolve(spawnOptions.cwd || process.cwd(), scriptPath);

        try {
            // Check if file exists asynchronously
            await fs.access(fullPath);
            onFileExists(fullPath);
        } catch (error) {
            if (error.code === "ENOENT") {
                console.log(`⚠️  File ${scriptPath} not found, creating it...`);

                // Ensure directory exists
                const dir = path.dirname(fullPath);
                try {
                    await fs.mkdir(dir, { recursive: true });
                } catch (mkdirError) {
                    if (mkdirError.code !== "EEXIST") {
                        throw mkdirError;
                    }
                }

                // Determine appropriate template
                const fileExt = path.extname(scriptPath).toLowerCase();
                let fileContent = template || getDefaultTemplate(fileExt, command);

                // Create the file
                await fs.writeFile(fullPath, fileContent, "utf8");
                onFileCreated(fullPath);
            } else {
                throw error;
            }
        }
    }

    // Spawn the child process
    const child = spawn(command, normalizedArgs, spawnOptions);

    // Attach event handlers
    child.stdout.on("data", onStdout);
    child.stderr.on("data", onStderr);
    child.on("close", onClose);
    child.on("error", onError);

    return child;
};

/**
 * Generates appropriate default template based on file extension and command
 */
function getDefaultTemplate(fileExt, command) {
    const timestamp = new Date().toISOString();

    switch (fileExt) {
        case ".js":
            return `// Auto-generated JavaScript file
// Created: ${timestamp}

console.log('Build configuration snapshot executed at:', new Date().toISOString());
console.log('Environment:', process.env.NODE_ENV || 'development');

export default {
  timestamp: new Date().toISOString(),
  environment: process.env.NODE_ENV || 'development'
};
`;

        case ".py":
            return `# Auto-generated Python file
# Created: ${timestamp}

import datetime
import os

print('Script executed at:', datetime.datetime.now().isoformat())
print('Environment:', os.environ.get('NODE_ENV', 'development'))
`;

        case ".sh":
            // Use regular string without template literals for the bash parts
            return `#!/bin/bash
# Auto-generated shell script
# Created: ${timestamp}

echo "Script executed at: $(date -Iseconds)"
echo "Environment: \${NODE_ENV:-development}"
`;

        case ".ts":
            return `// Auto-generated TypeScript file
// Created: ${timestamp}

console.log('TypeScript build config executed at:', new Date().toISOString());

export interface BuildConfig {
  timestamp: string;
  environment: string;
}

export const config: BuildConfig = {
  timestamp: new Date().toISOString(),
  environment: process.env.NODE_ENV || 'development'
};
`;

        default:
            if (command === "node") {
                return `// Auto-generated file
// Created: ${timestamp}

console.log('File executed successfully at:', new Date().toISOString());
`;
            }
            return `# Auto-generated file for ${command}
# Created: ${timestamp}
`;
    }
}

// Export for use in other modules
export default { executeCommand, getDefaultTemplate };


