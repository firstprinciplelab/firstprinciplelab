'use strict';

function bool(
  value,
  fallback,
) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (
    value === null
    || value === undefined
    || value === ''
  ) {
    return fallback;
  }

  return [
    '1',
    'true',
    'yes',
    'on',
    'enabled',
  ].includes(
    String(value)
      .trim()
      .toLowerCase(),
  );
}

function integer(
  value,
  fallback,
) {
  const input =
    String(value ?? '').trim();

  if (!/^[+-]?\d+$/.test(input)) {
    return fallback;
  }

  const parsed =
    Number(input);

  return Number.isSafeInteger(parsed)
    ? parsed
    : fallback;
}

export default Object.freeze({
  enabled:
    bool(
      process.env
        .VIEW_STUDIO_ENABLED,
      true,
    ),

  profile:
    process.env
      .VIEW_STUDIO_PROFILE
    || 'enterprise',

  strict:
    bool(
      process.env
        .VIEW_STUDIO_STRICT,
      true,
    ),

  discovery:
    bool(
      process.env
        .VIEW_STUDIO_DISCOVERY,
      true,
    ),

  discoveryPaths:
    process.env
      .VIEW_STUDIO_DISCOVERY_PATHS
    || 'app/View,resources/view-studio/stories,resources/view-studio/fixtures',

  sourceDirectories:
    process.env
      .VIEW_STUDIO_SOURCE_DIRS
    || 'resources/views',

  registerOnBoot:
    bool(
      process.env
        .VIEW_STUDIO_REGISTER_ON_BOOT,
      true,
    ),

  manifest:
    Object.freeze({
      required:
        bool(
          process.env
            .VIEW_STUDIO_MANIFEST_REQUIRED,
          false,
        ),

      verifyOnBoot:
        bool(
          process.env
            .VIEW_STUDIO_MANIFEST_VERIFY_ON_BOOT,
          false,
        ),

      path:
        process.env
          .VIEW_STUDIO_MANIFEST_PATH
        || 'storage/framework/view-studio/manifests/view-studio.json',
    }),

  limits:
    Object.freeze({
      definitions:
        integer(
          process.env
            .VIEW_STUDIO_MAX_DEFINITIONS,
          10_000,
        ),

      sourceBytes:
        integer(
          process.env
            .VIEW_STUDIO_MAX_SOURCE_BYTES,
          8_388_608,
        ),

      manifestBytes:
        integer(
          process.env
            .VIEW_STUDIO_MAX_MANIFEST_BYTES,
          16_777_216,
        ),

      issues:
        integer(
          process.env
            .VIEW_STUDIO_MAX_ISSUES,
          1_000,
        ),
    }),

  diagnostics:
    Object.freeze({
      maxDepth:
        integer(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_MAX_DEPTH,
          12,
        ),

      maxEntries:
        integer(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_MAX_ENTRIES,
          256,
        ),

      maxArrayItems:
        integer(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS,
          256,
        ),

      maxStringBytes:
        integer(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES,
          16_384,
        ),

      maxNodes:
        integer(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_MAX_NODES,
          10_000,
        ),

      includeStack:
        bool(
          process.env
            .VIEW_STUDIO_DIAGNOSTIC_INCLUDE_STACK,
          false,
        ),
    }),

  preview:
    Object.freeze({
      host:
        process.env
          .VIEW_STUDIO_PREVIEW_HOST
        || '127.0.0.1',

      port:
        integer(
          process.env
            .VIEW_STUDIO_PREVIEW_PORT,
          0,
        ),

      readOnly:
        bool(
          process.env
            .VIEW_STUDIO_PREVIEW_READ_ONLY,
          true,
        ),

      requireToken:
        bool(
          process.env
            .VIEW_STUDIO_PREVIEW_REQUIRE_TOKEN,
          true,
        ),
    }),

  watch:
    Object.freeze({
      debounceMs:
        integer(
          process.env
            .VIEW_STUDIO_WATCH_DEBOUNCE_MS,
          100,
        ),

      persistent:
        bool(
          process.env
            .VIEW_STUDIO_WATCH_PERSISTENT,
          false,
        ),
    }),
});
