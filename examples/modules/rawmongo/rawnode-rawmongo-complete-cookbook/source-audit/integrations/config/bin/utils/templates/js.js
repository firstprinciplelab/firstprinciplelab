'use strict';

/**
 * Build-time JavaScript template used by the legacy CLI helper.
 * The generated file is ESM because rawnode-config is an ESM package.
 */
export default function javascriptTemplate(options = {}) {
  const createdAt = options.timestamp || new Date().toISOString();
  return `// Auto-generated JavaScript file
// Created: ${createdAt}

console.log("Build configuration snapshot executed at:", new Date().toISOString());
console.log("Environment:", process.env.NODE_ENV || "development");

export default {
  timestamp: new Date().toISOString(),
  environment: process.env.NODE_ENV || "development",
};
`;
}
