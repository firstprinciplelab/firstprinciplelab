'use strict';
import { redact } from '../support/index.js';
export class IndexInspector { constructor(options = {}) { this.manager = options.manager || null; } async inspect(collection, options = {}) { const db = this.manager?.db?.(options.connection); const indexes = await db?.collection?.(collection)?.indexes?.(); return Object.freeze({ ok: Boolean(indexes), collection, indexes: redact(indexes || []) }); } }
export default IndexInspector;
