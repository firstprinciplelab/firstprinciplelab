# Public Media Library

A complete zero-dependency RawNode application using the canonical RNFS provider for public product media.

## Features

- public RNFS disk and relative storage link;
- bounded streamed upload;
- MIME, extension, filename, product ID, and size validation;
- SHA-256 and object metadata;
- deterministic RawNode Faker product/SVG fixtures;
- browser URL construction from `FS_LINK_STORAGE_URL`;
- bounded listing, cursor pagination, streaming download, and deletion;
- application Auth/Access middleware;
- audit and metrics;
- deterministic provider/server/storage shutdown.

## Tree

```text
app/
├── Http/
│   ├── Controllers/
│   │   ├── MediaPageController.js
│   │   ├── MediaUploadController.js
│   │   └── MediaDownloadController.js
│   ├── Middleware/
│   │   ├── AuthenticateMediaUser.js
│   │   └── AuthorizeMediaUpload.js
│   └── Requests/UploadMediaRequest.js
├── Services/MediaStorageService.js
└── Providers/MediaServiceProvider.js
bootstrap/app.js
config/filesystem.js
resources/views/layouts/media.rnv
resources/views/media/index.rnv
resources/assets/css/media.css
resources/assets/js/media.js
routes/web.js
tests/media-upload.test.js
tests/media-download.test.js
tests/storage-link.test.js
.env.example
```

## Run

From the cookbook root:

```bash
node --test applications/public-media-library/tests/*.test.js
node examples/fs/public-media-library/run.mjs
```

Expected: three passing integration tests and a wrapper result with `ok: true`. Tests use temporary local directories and memory metadata and leave no persistent files.

## Production boundary

Attach the real RawNode HTTP router, Auth, Access, Logger, Events, and static-file service. Keep request limits, malware/content scanning, quota decisions, and user authorization at the application boundary. The public link’s copy fallback is a publication snapshot, not live synchronization.

## Validation status

Source-verified, test-verified, and executed in this package. No cloud account is required for the test profile.
