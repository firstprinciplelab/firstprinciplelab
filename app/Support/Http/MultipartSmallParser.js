'use strict';

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export async function parseMultipartSmall(req, {
  maxBytes = 8 * 1024 * 1024,
  uploadDirPrefix = 'rawnode-upload-',
} = {}) {
  const contentType = String(req.headers?.['content-type'] || '');
  const match = /multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);

  if (!match) {
    throw Object.assign(new Error('Expected multipart/form-data request.'), {
      status: 415,
      code: 'MULTIPART_REQUIRED',
    });
  }

  const boundary = `--${match[1] || match[2]}`;
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > maxBytes) {
      throw Object.assign(new Error(`Multipart body exceeded ${maxBytes} bytes.`), {
        status: 413,
        code: 'MULTIPART_TOO_LARGE',
      });
    }

    chunks.push(chunk);
  }

  const buffer = Buffer.concat(chunks);
  const tempDir = await mkdtemp(path.join(tmpdir(), uploadDirPrefix));
  const files = [];
  const fields = {};

  const parts = buffer.toString('binary').split(boundary).slice(1, -1);

  for (const rawPart of parts) {
    const part = rawPart.replace(/^\r\n/, '').replace(/\r\n$/, '');
    const splitAt = part.indexOf('\r\n\r\n');

    if (splitAt === -1) continue;

    const rawHeaders = part.slice(0, splitAt);
    const rawBody = part.slice(splitAt + 4);

    const headers = Object.create(null);
    for (const line of rawHeaders.split('\r\n')) {
      const colon = line.indexOf(':');
      if (colon === -1) continue;
      headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
    }

    const disposition = headers['content-disposition'] || '';
    const name = /name="([^"]+)"/.exec(disposition)?.[1] || '';
    const filename = /filename="([^"]*)"/.exec(disposition)?.[1] || '';

    if (!name) continue;

    if (!filename) {
      fields[name] = Buffer.from(rawBody, 'binary').toString('utf8');
      continue;
    }

    const safeName = filename
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 120);

    const tempPath = path.join(tempDir, cryptoSafeId() + '-' + safeName);
    await writeFile(tempPath, Buffer.from(rawBody, 'binary'));

    files.push({
      field: name,
      originalName: filename,
      safeName,
      contentType: headers['content-type'] || 'application/octet-stream',
      size: Buffer.byteLength(rawBody, 'binary'),
      tempPath,
    });
  }

  return {
    fields,
    files,
    tempDir,
    async cleanup() {
      await rm(tempDir, { recursive: true, force: true });
    },
  };
}

function cryptoSafeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}