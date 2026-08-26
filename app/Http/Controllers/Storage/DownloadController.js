'use strict';
import { pipeline } from 'node:stream/promises';
export default class DownloadController { constructor(app) { this.app = app; } async show(req, res) { const prepared = await this.app.resolve('storage.studio').downloads.prepare(decodeURIComponent(req.params.uri), { method: req.method, headers: req.headers }, { principal: req.user, tenantId: req.tenantId }); res.statusCode = prepared.status; for (const [name, value] of Object.entries(prepared.headers)) res.setHeader(name, value); if (!prepared.stream) return res.end(); return pipeline(prepared.stream, res); } }
