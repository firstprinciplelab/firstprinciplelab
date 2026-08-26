// app/Http/Controllers/PwaController.js

import fs from 'node:fs/promises';
import path from 'node:path';

const PUBLIC_ROOT = path.join(process.cwd(), 'public');

async function readPublic(relativePath) {
  const clean = String(relativePath || '').replace(/^\/+/, '');
  const absolute = path.resolve(PUBLIC_ROOT, clean);
  const rel = path.relative(PUBLIC_ROOT, absolute);

  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw Object.assign(new Error('Invalid public file path.'), { statusCode: 400 });
  }

  return fs.readFile(absolute);
}

function status(error, fallback = 500) {
  const code = Number(error?.statusCode || error?.status);
  return Number.isInteger(code) && code >= 400 && code <= 599 ? code : fallback;
}

export default class PwaController {
  async manifest(req, res) {
    try {
      const body = await readPublic('manifest.json');
      return res
        .status(200)
        .header('Content-Type', 'application/manifest+json; charset=utf-8')
        .header('Cache-Control', 'public, max-age=300')
        .send(body);
    } catch (err) {
      return res.status(status(err)).json({ ok: false, message: err.message || 'Manifest unavailable.' });
    }
  }

  async serviceWorker(req, res) {
    try {
      const body = await readPublic('sw.js');
      return res
        .status(200)
        .header('Content-Type', 'text/javascript; charset=utf-8')
        .header('Cache-Control', 'no-cache, no-store, must-revalidate')
        .header('Service-Worker-Allowed', '/')
        .send(body);
    } catch (err) {
      return res.status(status(err)).send('// service worker unavailable');
    }
  }

  async offline(req, res) {
    try {
      const body = await readPublic('offline.html');
      return res
        .status(200)
        .header('Content-Type', 'text/html; charset=utf-8')
        .header('Cache-Control', 'no-store')
        .send(body);
    } catch (err) {
      return res.status(status(err)).send('Offline');
    }
  }
}

export { PwaController };