'use strict';

import { multipart } from '#http-server';
import config from '#configs/files.js';
import { getFileRuntime } from '../Runtime/FileRuntime.js';
import { param } from './fileRequest.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export const fileUploadMiddleware = multipart({
  limitBytes: config.upload.maxFileBytes + config.upload.maxFieldBytes * 8,
  maxFileBytes: config.upload.maxFileBytes,
  maxFieldBytes: config.upload.maxFieldBytes,
  maxFiles: 1,
  maxFields: 8,
  maxParts: config.upload.maxParts,
  onField(name, value, _part, req) {
    req.fileUploadFields ||= Object.create(null);
    req.fileUploadFields[name] = value;
  },
  async onFile(info, req) {
    const actor = req.fileActor || await requireStudioActor(req);
    await assertStudioPermission(actor, 'studio.artifacts.upload');
    req.fileActor = actor;
    const runtime = await getFileRuntime();
    const context = await runtime.uploads.beginUpload({
      assetId: param(req, 'asset'),
      token: req.fileUploadFields?.uploadToken,
      fileInfo: info,
      actor,
    });
    req.fileUploadContext = context;
    return {
      stream: context.handle.stream,
      path: context.handle.tempPath || null,
      metadata: { assetId: context.asset.id, versionId: context.version.id },
    };
  },
});

export default fileUploadMiddleware;
