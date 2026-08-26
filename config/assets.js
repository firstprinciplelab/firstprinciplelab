'use strict';

// config/assets.js

export default {
  // Public URL base (optional). Example: https://cdn.example.com
  baseUrl: process.env.ASSET_URL || "",

  // URL mount in the browser. Example: "/assets".
  mount: "/assets",

  // Disk directory under /public that contains mounted assets.
  // If you want URL mount != disk folder, set this.
  // Example: mount "/assets" but diskSubdir "static" => /public/static/*
  diskSubdir: "assets",


    // ------------------------------------------------------------
  // Source assets (unbundled) – developer DX
  // ------------------------------------------------------------
  // Convention:
  //   resources/assets/**  (authoring)
  //   public/assets/**     (deploy / built / published)
  //
  // When enabled, RawNode can serve resources/assets under the SAME URL mount
  // (default: /assets/*) in development, falling through to public assets when missing.
  //
  // This lets templates keep using `asset()` while developers edit files in resources/assets.
  source: {
    // default: enabled in non-production
    enabled: process.env.NODE_ENV !== "production" && process.env.APP_ENV !== "production",

    // Where source files live (relative to project root or absolute path)
    root: "resources/assets",

    // URL mount to serve them from. If omitted, RawNode reuses `mount`.
    // mount: "/assets",

    // Static middleware options for source assets (dev defaults: no long-term caching)
    static: {
      maxAgeSeconds: 0,
      cacheControl: true,
      etag: true,
      precompressed: false,
    },
  },


  // Legacy URL aliases (templates can keep using /css, /js, /img...)
  // These rewrite INTO the mount.
  aliases: {
    "/css": "/assets/css",
    "/js": "/assets/js",
    "/img": "/assets/img",
    "/fonts": "/assets/fonts",
    "/less": "/assets/less",
    "/swf": "/assets/swf",
  },

  // Root public files to serve (allowlist).
  // Supports exact matches and prefix rules ending in "/*".
  rootFiles: [
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
    "/site.webmanifest",
    "/manifest.json",
    "/browserconfig.xml",
    "/apple-touch-icon.png",
    "/apple-touch-icon-precomposed.png",
    "/mstile-150x150.png",
    "/.well-known/*",
  ],

  // Options for the root allowlisted static middleware (public root)
  rootStatic: {
    // allow extensionless /.well-known/* files
    skipNoExt: false,

    // smaller caching for root metadata files
    maxAgeSeconds: process.env.NODE_ENV === "production" ? 3600 : 0,
    cacheControl: true,
    etag: true,
  },

  // Options for the mounted assets static middleware (public/<diskSubdir>)
  static: {
    // caching
    maxAgeSeconds: process.env.NODE_ENV === "production" ? 31536000 : 0,
    immutableMaxAgeSeconds: process.env.NODE_ENV === "production" ? 31536000 : 0,
    immutableFingerprints: true,
    cacheControl: true,
    etag: true,

    // perf
    precompressed: true,
    statCacheMax: 8192,
    statCacheTtlMs: 2000,

    // microcache (enabled when > 0)
    memoryCacheMaxBytes: 16 * 1024 * 1024,
    memoryCacheMaxEntries: 2048,
    memoryCacheMaxFileSizeBytes: 256 * 1024,

    // behavior
    dotfiles: "ignore",
    index: null,

    // if true, skip non-file-looking URLs; if false, attempt stat()
    skipNoExt: false,

    // range
    range: true,

    // pass errors to next(err) instead of throwing
    fallthrough: true,
  },
};
