module.exports = {
  apps: [{
    name: "rawpress-engine",
    script: "./src/Rawnode/boot.js",
    instances: 1, // Stateful WebSockets = Single Instance (Monolith Mode)
    autorestart: true,
    watch: false, // Don't watch in production (saves CPU)
    max_memory_restart: '500M', // Kill if memory leaks
    env: {
      NODE_ENV: "development",
      RAW_SOCKET_SECRET: "rawpress_secure_local_key", // Fallback
      RAWPRESS_WS_PORT: 3000
    },
    env_production: {
      NODE_ENV: "production",
      // In production, these should be loaded from your .env file automatically by boot.js
      // but we can enforce overrides here.
    },
    error_file: "./storage/logs/node-error.log",
    out_file: "./storage/logs/node-output.log",
    time: true // Add timestamps to logs
  }]
};
